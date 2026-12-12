import { useEffect, useState, type ReactNode } from 'react';
import { getNimiShell, waitForNimiShell, type NimiShellElement } from '@nimiplatform/app-shell';
import type { EvalModelSlot } from './run-evaluation';
import { NimiShellContext } from './nimi-shell-context';

function editorState(shell: NimiShellElement | null) {
  const snapshot = shell?.snapshot;
  if (!snapshot || snapshot.identity.status !== 'signed-in' || snapshot.pendingRevocation) {
    return { scope: null, viewKey: null };
  }
  const scope = snapshot.runtime.status === 'connected' ? snapshot.runtime.scope : null;
  return { scope, viewKey: snapshot.webView?.viewKey ?? scope?.viewKey ?? null };
}

export function NimiShellProvider({ children }: { children: ReactNode }) {
  const [shell, setShell] = useState<NimiShellElement | null>(() => getNimiShell());
  const [{ scope, viewKey }, setState] = useState(() => editorState(shell));
  const [models, setModels] = useState<EvalModelSlot[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void waitForNimiShell({ signal }).then((host) => {
      if (signal.aborted) return;
      setShell(host);
      const sync = () => setState(editorState(host));
      host.addEventListener('nimi:state-change', sync, { signal });
      host.addEventListener('nimi:scope-change', sync, { signal });
      host.addEventListener('nimi:revoked', sync, { signal });
      sync();
    }, () => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    setModels(null);
    if (!scope || !shell) return;
    const slots = shell.bootstrap.aiSlots?.filter(slot => slot.capabilityContract === 'text.generate') ?? [];
    let revision = 0;
    const refresh = async () => {
      const turn = ++revision;
      const choices = await Promise.allSettled(slots.map(async ({ slotId, label }) => {
        const snapshot = await scope.client.aiConfig.get({ slotId });
        const text = snapshot.effectiveSelections.find(item => item.capabilityContract === 'text.generate');
        if (text?.state !== 'ready') return null;
        const resource = text.resource;
        const name = resource?.oneofKind === 'local' ? resource.local.label
          : resource?.oneofKind === 'cloud' ? resource.cloud.target.label || resource.cloud.target.target.modelId
          : resource?.oneofKind === 'external' ? resource.external.target.displayName || resource.external.target.modelName : '';
        return { slotId, revision: snapshot.revision, name: name || label || slotId };
      }));
      if (revision === turn && !scope.signal.aborted) {
        setModels(choices.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []));
      }
    };
    void refresh();
    const changed = (event: CustomEvent<{ slotId: string }>) => {
      if (slots.some(slot => slot.slotId === event.detail.slotId)) void refresh();
    };
    shell.addEventListener('nimi:slot-change', changed);
    return () => {
      revision++;
      shell.removeEventListener('nimi:slot-change', changed);
    };
  }, [scope, shell]);

  return (
    <NimiShellContext.Provider value={{ scope, viewKey, models, openModelDrawer: () => shell?.openModelDrawer('main') }}>
      {children}
    </NimiShellContext.Provider>
  );
}
