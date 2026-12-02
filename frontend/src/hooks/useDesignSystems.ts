import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NimiAppScope } from '@nimiplatform/kit/auth/app';
import toast from 'react-hot-toast';
import { createDesignSystemsClient, type DesignSystemPayload } from '../lib/design-systems';
import type { DesignSystem } from '../types';

export function useDesignSystems(scope: NimiAppScope | null, carrier: 'desktop' | 'web') {
  const client = useMemo(() => scope && createDesignSystemsClient(scope, carrier), [scope, carrier]);
  const [designSystems, setDesignSystems] = useState<DesignSystem[]>([]);
  const [loadedClient, setLoadedClient] = useState<typeof client>(null);
  useEffect(() => {
    if (!scope || !client) return;
    let active = true;
    client.fetchDesignSystems().then(records => {
      if (active && !scope.signal.aborted) { setDesignSystems(records); setLoadedClient(client); }
    }, error => {
      if (active && !scope.signal.aborted) toast.error(`Could not load design systems: ${error instanceof Error ? error.message : String(error)}`);
    });
    return () => { active = false; };
  }, [client, scope]);
  const connected = useCallback(() => {
    if (!client || !scope || scope.signal.aborted) throw new Error('Connect your runtime to change design systems.');
    return client;
  }, [client, scope]);
  const create = useCallback(async (payload: DesignSystemPayload) => {
    const created = await connected().createDesignSystem(payload);
    scope!.signal.throwIfAborted(); setDesignSystems(current => [...current, created]); return created;
  }, [connected, scope]);
  const update = useCallback(async (id: string, payload: Partial<DesignSystemPayload>) => {
    const updated = await connected().updateDesignSystem(id, payload);
    scope!.signal.throwIfAborted(); setDesignSystems(current => current.map(item => item.id === id ? updated : item)); return updated;
  }, [connected, scope]);
  const remove = useCallback(async (id: string) => {
    await connected().deleteDesignSystem(id);
    scope!.signal.throwIfAborted(); setDesignSystems(current => current.filter(item => item.id !== id));
  }, [connected, scope]);
  return { designSystems, isLoading: !client || client !== loadedClient, createDesignSystem: create, updateDesignSystem: update, deleteDesignSystem: remove };
}
