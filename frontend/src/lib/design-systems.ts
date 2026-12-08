import type { NimiAppScope } from '@nimiplatform/app-shell';
import type { DesignSystem } from '../types';
import { createAppRecordStore } from './record-store';

export type DesignSystemPayload = Pick<DesignSystem, 'name' | 'content'>;
export const NEW_DESIGN_SYSTEM_CONTENT = '';

export function parseDesignSystem(value: unknown): DesignSystem {
  if (!value || typeof value !== 'object') throw new Error('Invalid design system.');
  const { id, name, content, createdAt, updatedAt } = value as Record<string, unknown>;
  if (
    typeof id !== 'string' || !id ||
    typeof name !== 'string' || !name.trim() ||
    typeof content !== 'string' ||
    typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt)) ||
    typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))
  ) {
    throw new Error('Invalid design system.');
  }
  return { id, name: name.trim(), content, createdAt, updatedAt };
}

export function createDesignSystemsClient(scope: NimiAppScope) {
  const { signal, client } = scope;
  const records = createAppRecordStore(client.storage.assets, 'design-systems', parseDesignSystem);
  return {
    fetchDesignSystems: () => records.list(),
    async createDesignSystem(payload: DesignSystemPayload) {
      const now = new Date().toISOString();
      const record = parseDesignSystem({
        ...payload,
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
      });
      signal.throwIfAborted();
      await records.write(record, null);
      return record;
    },
    async updateDesignSystem(id: string, changes: Partial<DesignSystemPayload>) {
      const current = await records.readVersion(id);
      if (!current) throw new Error('This design system no longer exists.');
      signal.throwIfAborted();
      const record = parseDesignSystem({
        ...current.record,
        ...changes,
        updatedAt: new Date().toISOString(),
      });
      await records.write(record, current.sha256);
      return record;
    },
    deleteDesignSystem: (id: string) => records.remove(id),
  };
}
