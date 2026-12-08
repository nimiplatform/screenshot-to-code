import type { NimiAppScope } from '@nimiplatform/app-shell';

type AppAssets = Pick<NimiAppScope['client']['storage']['assets'], 'list' | 'read' | 'write' | 'remove'>;

const MAX_RECORD_BYTES = 16 * 1024 * 1024;

function isMissingStorageEntry(error: unknown): boolean {
  const detail = error as { reasonCode?: string; code?: string } | null;
  const code = detail?.reasonCode ?? detail?.code;
  return code === 'APP_STORAGE_ENTRY_NOT_FOUND' || code === 'not-found';
}

/**
 * JSON record store directly over `scope.client.storage.assets`.
 * Works identically in Desktop managed-web and Hosted web carriers.
 */
export function createAppRecordStore<T extends { readonly id: string }>(
  assets: AppAssets,
  prefix: string,
  parse: (value: unknown) => T,
) {
  const recordPath = (id: string) => `${prefix}/${encodeURIComponent(id)}.json`;

  async function readPath(relativePath: string): Promise<{ record: T; sha256: string } | null> {
    try {
      const source = await assets.read({ relativePath });
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let text = '';
      let bytes = 0;
      for await (const chunk of source.body) {
        bytes += chunk.byteLength;
        if (bytes > MAX_RECORD_BYTES) throw new Error('App record exceeds 16 MiB.');
        text += decoder.decode(chunk, { stream: true });
      }
      text += decoder.decode();
      const record = parse(JSON.parse(text));
      if (recordPath(record.id) !== relativePath) {
        throw new Error('Stored record identity does not match its path.');
      }
      return { record, sha256: source.asset.sha256 };
    } catch (error) {
      if (isMissingStorageEntry(error)) return null;
      throw error;
    }
  }

  async function listVersions() {
    const records: { record: T; sha256: string }[] = [];
    let cursor = '';
    do {
      let page;
      try {
        page = await assets.list({ prefix: `${prefix}/`, ...(cursor ? { cursor } : {}) });
      } catch (error) {
        if (!cursor && isMissingStorageEntry(error)) return records;
        throw error;
      }
      for (const asset of page.assets) {
        const record = await readPath(asset.relativePath);
        if (record) records.push(record);
      }
      cursor = page.nextCursor;
    } while (cursor);
    return records;
  }

  return {
    read: async (id: string) => (await readPath(recordPath(id)))?.record ?? null,
    readVersion: (id: string) => readPath(recordPath(id)),
    list: async () => (await listVersions()).map((value) => value.record),
    listVersions,
    async write(record: T, expectedSha256?: string | null): Promise<void> {
      const normalized = parse(JSON.parse(JSON.stringify(record)));
      const body = new TextEncoder().encode(JSON.stringify(normalized));
      if (body.byteLength > MAX_RECORD_BYTES) throw new Error('App record exceeds 16 MiB.');
      await assets.write({
        relativePath: recordPath(normalized.id),
        mediaType: 'application/json',
        body,
        overwrite: expectedSha256 === undefined,
        ...(typeof expectedSha256 === 'string' ? { expectedSha256 } : {}),
      });
    },
    async remove(id: string): Promise<void> {
      await assets.remove(recordPath(id));
    },
  };
}
