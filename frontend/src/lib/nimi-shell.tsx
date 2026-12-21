import { useEffect, useState, type ReactNode } from 'react';
import { getNimiShell, waitForNimiShell, type NimiShellElement } from '@nimiplatform/app-shell';
import type { GenerationModel } from '../types';
import { editorLanguage } from './editor-language';
import { generationModel } from './generation-model';
import { NimiShellContext } from './nimi-shell-context';
import {
  applyShellRevoked,
  applyShellScopeChange,
  applyShellStateChange,
  initialShellSessionState,
} from './nimi-shell-state';

const chineseLabels: Record<string, string> = {
  main: '代码生成',
  compare: '代码对比',
  image: '图像生成',
  locate: '素材提取',
};

export function NimiShellProvider({ children }: { children: ReactNode }) {
  const [shell, setShell] = useState<NimiShellElement | null>(() => getNimiShell());
  const [{ scope, viewKey, workspaceEpoch }, setState] = useState(() =>
    initialShellSessionState(shell?.snapshot),
  );
  const [models, setModels] = useState<GenerationModel[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void waitForNimiShell({ signal }).then((host) => {
      if (signal.aborted) return;
      setShell(host);
      host.addEventListener(
        'nimi:scope-change',
        (event) => {
          setState((prev) => applyShellScopeChange(prev, event.detail, host.snapshot));
        },
        { signal },
      );
      host.addEventListener(
        'nimi:state-change',
        (event) => {
          setState((prev) => applyShellStateChange(prev, event.detail.snapshot));
        },
        { signal },
      );
      host.addEventListener(
        'nimi:revoked',
        () => {
          setState((prev) => applyShellRevoked(prev));
        },
        { signal },
      );
      setState((prev) => applyShellStateChange(prev, host.snapshot));
    }, () => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    setModels(null);
    const declared = shell?.bootstrap.aiSlots;
    if (!shell || !declared) return;
    const localized = editorLanguage === 'zh'
      ? declared.map(slot => ({ ...slot, label: chineseLabels[slot.slotId] ?? slot.label }))
      : declared;
    shell.setDeclaredSlots(localized);
    if (!scope) return;
    const slots = localized.filter(slot => slot.capabilityContract === 'text.generate');
    const revisions = new Map<string, number>();
    const choices = new Map<string, GenerationModel | null>();
    const refresh = async ({ slotId, label }: typeof slots[number]) => {
      const turn = (revisions.get(slotId) ?? 0) + 1;
      revisions.set(slotId, turn);
      const snapshot = await scope.client.aiConfig.get({ slotId }).catch(() => null);
      if (scope.signal.aborted || revisions.get(slotId) !== turn) return;
      const text = snapshot?.effectiveSelections.find(item => item.capabilityContract === 'text.generate');
      choices.set(slotId, snapshot && text?.state === 'ready'
        ? generationModel(slotId, snapshot.revision, text, label) : null);
      if (choices.size === slots.length) {
        setModels(slots.flatMap(slot => choices.get(slot.slotId) ?? []));
      }
    };
    slots.forEach(slot => void refresh(slot));
    const changed = (event: CustomEvent<{ slotId: string }>) => {
      const slot = slots.find(item => item.slotId === event.detail.slotId);
      if (slot) void refresh(slot);
    };
    shell.addEventListener('nimi:slot-change', changed);
    return () => {
      revisions.clear();
      shell.removeEventListener('nimi:slot-change', changed);
    };
  }, [scope, shell]);

  return (
    <NimiShellContext.Provider value={{ scope, viewKey, workspaceEpoch, models, shell }}>
      {children}
    </NimiShellContext.Provider>
  );
}
