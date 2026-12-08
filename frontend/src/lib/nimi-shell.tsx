import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  getNimiShell,
  waitForNimiShell,
  type NimiAppScope,
  type NimiAppSessionSnapshot,
  type NimiShellElement,
  type NimiShellSlotState,
} from '@nimiplatform/app-shell';
import {
  EMPTY_SLOTS,
  NimiShellContext,
  type AiSlotId,
  type SlotStatesMap,
} from './nimi-shell-context';

function readSlots(shell: NimiShellElement): SlotStatesMap {
  return {
    main: shell.getSlotState('main'),
    image: shell.getSlotState('image'),
    locate: shell.getSlotState('locate'),
  };
}

function readViewKey(snapshot: NimiAppSessionSnapshot | null): string | null {
  if (!snapshot) return null;
  if (snapshot.webView?.viewKey) return snapshot.webView.viewKey;
  if (snapshot.runtime.status === 'connected') return snapshot.runtime.scope.viewKey;
  return null;
}

export function NimiShellProvider({ children }: { children: ReactNode }) {
  const [shell, setShell] = useState<NimiShellElement | null>(() => {
    const existing = getNimiShell();
    return existing?.ready ? existing : null;
  });
  const [scope, setScope] = useState<NimiAppScope | null>(() => shell?.scope ?? null);
  const [snapshot, setSnapshot] = useState<NimiAppSessionSnapshot | null>(() => shell?.snapshot ?? null);
  const [viewKey, setViewKey] = useState<string | null>(() => readViewKey(shell?.snapshot ?? null));
  const [slots, setSlots] = useState<SlotStatesMap>(() => (shell ? readSlots(shell) : EMPTY_SLOTS));

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    let attached: NimiShellElement | null = null;

    const syncAll = (el: NimiShellElement) => {
      setShell(el);
      setScope(el.scope);
      setSnapshot(el.snapshot);
      setViewKey(readViewKey(el.snapshot));
      setSlots(readSlots(el));
    };

    const onReady = () => {
      if (active && attached) syncAll(attached);
    };
    const onScopeChange = (event: CustomEvent<{ readonly scope: NimiAppScope | null; readonly viewKey: string | null }>) => {
      if (!active || !attached) return;
      setScope(event.detail.scope);
      setViewKey(event.detail.viewKey ?? readViewKey(attached.snapshot));
      setSnapshot(attached.snapshot);
      setSlots(readSlots(attached));
    };
    const onStateChange = (event: CustomEvent<{ readonly snapshot: NimiAppSessionSnapshot }>) => {
      if (!active || !attached) return;
      setSnapshot(event.detail.snapshot);
      setScope(attached.scope);
      setViewKey(readViewKey(event.detail.snapshot));
    };
    const onSlotChange = (event: CustomEvent<{ readonly slotId: string; readonly slot: NimiShellSlotState }>) => {
      if (!active || !attached) return;
      const { slotId, slot } = event.detail;
      if (slotId === 'main' || slotId === 'image' || slotId === 'locate') {
        setSlots((prev) => ({ ...prev, [slotId]: slot }));
      } else {
        setSlots(readSlots(attached));
      }
    };

    void waitForNimiShell({ signal: controller.signal })
      .then((el) => {
        if (!active) return;
        attached = el;
        syncAll(el);
        el.addEventListener('nimi:ready', onReady);
        el.addEventListener('nimi:scope-change', onScopeChange);
        el.addEventListener('nimi:state-change', onStateChange);
        el.addEventListener('nimi:slot-change', onSlotChange);
      })
      .catch(() => {
        // Ignore abort or timeout when shell is not mounted (e.g. unit test environment).
      });

    return () => {
      active = false;
      controller.abort();
      if (attached) {
        attached.removeEventListener('nimi:ready', onReady);
        attached.removeEventListener('nimi:scope-change', onScopeChange);
        attached.removeEventListener('nimi:state-change', onStateChange);
        attached.removeEventListener('nimi:slot-change', onSlotChange);
      }
    };
  }, []);

  const openModelDrawer = useCallback(
    (slotId?: AiSlotId) => {
      const target = shell ?? getNimiShell();
      target?.openModelDrawer(slotId);
    },
    [shell],
  );

  return (
    <NimiShellContext.Provider value={{ shell, scope, viewKey, snapshot, slots, openModelDrawer }}>
      {children}
    </NimiShellContext.Provider>
  );
}
