import type { NimiAppScope } from '@nimiplatform/app-shell';
import { createDesignSystemsClient } from './design-systems';
import { createAppRecordStore } from './record-store';

function createMemoryAssets() {
  const store = new Map<string, { bytes: Uint8Array; sha256: string }>();
  let rev = 0;

  return {
    async list({ prefix }: { prefix?: string } = {}) {
      const assets = [...store.keys()]
        .filter((relativePath) => !prefix || relativePath.startsWith(prefix))
        .map((relativePath) => ({ relativePath, sha256: store.get(relativePath)!.sha256 }));
      return { assets, nextCursor: '' };
    },
    async read({ relativePath }: { relativePath: string }) {
      const entry = store.get(relativePath);
      if (!entry) {
        throw Object.assign(new Error('Not found'), { reasonCode: 'APP_STORAGE_ENTRY_NOT_FOUND' });
      }
      const bytes = entry.bytes;
      return {
        asset: { relativePath, sha256: entry.sha256 },
        body: (async function* () {
          yield bytes;
        })(),
      };
    },
    async write({
      relativePath,
      body,
      overwrite,
      expectedSha256,
    }: {
      relativePath: string;
      mediaType: string;
      body: Uint8Array;
      overwrite?: boolean;
      expectedSha256?: string;
    }) {
      const existing = store.get(relativePath);
      if (expectedSha256 !== undefined) {
        if (!existing || existing.sha256 !== expectedSha256) {
          throw new Error('CAS mismatch');
        }
      } else if (!overwrite && existing) {
        throw new Error('Already exists');
      }
      store.set(relativePath, { bytes: new Uint8Array(body), sha256: `sha-${++rev}` });
    },
    async remove(relativePath: string) {
      store.delete(relativePath);
    },
  };
}

test('createAppRecordStore round-trips records with CAS checks and missing-entry handling', async () => {
  const assets = createMemoryAssets();
  const store = createAppRecordStore(
    assets as unknown as NimiAppScope['client']['storage']['assets'],
    'items',
    (v) => v as { id: string; title: string },
  );

  expect(await store.list()).toEqual([]);
  expect(await store.read('missing')).toBeNull();

  await store.write({ id: 'one', title: 'First' }, null);
  const v1 = await store.readVersion('one');
  expect(v1?.record).toEqual({ id: 'one', title: 'First' });

  await expect(store.write({ id: 'one', title: 'Dup' }, null)).rejects.toThrow('Already exists');
  await store.write({ id: 'one', title: 'Updated' }, v1!.sha256);
  expect(await store.read('one')).toEqual({ id: 'one', title: 'Updated' });

  await store.remove('one');
  expect(await store.read('one')).toBeNull();
});

test('createDesignSystemsClient persists design systems directly via storage.assets without integration proxy', async () => {
  const assets = createMemoryAssets();
  const scope = {
    signal: new AbortController().signal,
    client: { storage: { assets } },
  } as unknown as NimiAppScope;

  const client = createDesignSystemsClient(scope);
  expect(await client.fetchDesignSystems()).toEqual([]);

  const created = await client.createDesignSystem({ name: 'Editorial', content: 'Use serif headings.' });
  expect(created.name).toBe('Editorial');
  expect(await client.fetchDesignSystems()).toEqual([created]);

  const updated = await client.updateDesignSystem(created.id, { content: 'Use Playfair Display.' });
  expect(updated.content).toBe('Use Playfair Display.');

  await client.deleteDesignSystem(created.id);
  expect(await client.fetchDesignSystems()).toEqual([]);
});
