import type { NimiLocalAppClient } from '@nimiplatform/sdk/app';
import { createNimiAppRecordStore } from '@nimiplatform/kit/core/app-record-storage';

export const LIBRARY_ID = 'io.github.nimiplatform.screenshot-to-code.designs.v1';
export const operations = { list: 'design.list', create: 'design.create', update: 'design.update', remove: 'design.remove' } as const;
export type DesignSystem = { id: string; name: string; content: string; createdAt: string; updatedAt: string };
export type DesignSystemPayload = Pick<DesignSystem, 'name' | 'content'>;
export function parseDesignSystem(value: unknown): DesignSystem {
  if (!value || typeof value !== 'object') throw new Error('Invalid design system.');
  const { id, name, content, createdAt, updatedAt } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !id || typeof name !== 'string' || !name.trim() || typeof content !== 'string' ||
      typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt)) || typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))) throw new Error('Invalid design system.');
  return { id, name: name.trim(), content, createdAt, updatedAt };
}

type Assets = Pick<NimiLocalAppClient['storage']['assets'], 'read' | 'write' | 'list' | 'remove'>;
export function designLibrary(assets: Assets, signal: AbortSignal) {
  const records = createNimiAppRecordStore(assets, 'design-systems', parseDesignSystem);
  return {
    fetchDesignSystems: () => records.list(),
    async createDesignSystem(payload: DesignSystemPayload) {
      const now = new Date().toISOString();
      const record = parseDesignSystem({ ...payload, id: crypto.randomUUID(), createdAt: now, updatedAt: now });
      signal.throwIfAborted(); await records.write(record, null); return record;
    },
    async updateDesignSystem(id: string, changes: Partial<DesignSystemPayload>) {
      const current = await records.readVersion(id);
      if (!current) throw new Error('This design system no longer exists.');
      signal.throwIfAborted();
      const record = parseDesignSystem({ ...current.record, ...changes, updatedAt: new Date().toISOString() });
      await records.write(record, current.sha256); return record;
    },
    deleteDesignSystem: (id: string) => records.remove(id),
  };
}
