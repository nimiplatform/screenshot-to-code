import type { NimiElectronAppBusinessServices } from '@nimiplatform/kit/shell/electron/main';
import { designLibrary, LIBRARY_ID, operations } from './design-library.js';

const text = { type: 'string' };
const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const record = object({ id: text, name: text, content: text, createdAt: text, updatedAt: text });
const id = { type: 'string', minLength: 1, maxLength: 64 };
const name = { type: 'string', minLength: 1, maxLength: 256 };
const content = { type: 'string', maxLength: 64000 };
function operation(name: string, displayName: string, input: object, output: object, effect: 'read'|'write') {
  return { name, displayName, description: displayName + ' in the desktop design library.', inputSchemaJson: JSON.stringify(input), outputSchemaJson: JSON.stringify(output), effect, supportsCancel: false, retryPolicy: 'none' };
}
export function provideDesignLibrary(services: NimiElectronAppBusinessServices) {
  const controller = new AbortController(); const { signal } = controller;
  const api = services.integration, library = designLibrary(services.storage.assets, signal);
  let targetRef: string | undefined;
  async function dispatch(op: string, raw: string) {
    signal.throwIfAborted(); const input: unknown = JSON.parse(raw);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid design request.');
    const p = input as Record<string, unknown>;
    if (op === operations.list && !Object.keys(p).length) return { records: await library.fetchDesignSystems() };
    if (op === operations.remove && typeof p.id === 'string') { await library.deleteDesignSystem(p.id); return { removed: true }; }
    if (typeof p.name !== 'string' || typeof p.content !== 'string') throw new Error('A design needs a name and content.');
    const payload = { name: p.name, content: p.content };
    if (op === operations.create) return library.createDesignSystem(payload);
    if (op === operations.update && typeof p.id === 'string') return library.updateDesignSystem(p.id, payload);
    throw new Error('Unknown design operation.');
  }
  async function serve() {
    const target = await api.registerProvider({ integrationId: LIBRARY_ID, displayName: 'Screenshot to Code design systems', skill: 'Manage the saved design instructions used by the editor on this PC. Writes change the library; requests are not automatically repeated.', operations: [
      operation(operations.list, 'List saved design systems', object({}), object({ records: { type: 'array', items: record } }), 'read'),
      operation(operations.create, 'Create design system', object({ name, content }), record, 'write'),
      operation(operations.update, 'Update design system', object({ id, name, content }), record, 'write'),
      operation(operations.remove, 'Delete design system', object({ id }), object({ removed: { type: 'boolean' } }), 'write'),
    ] });
    targetRef = target.targetRef;
    try {
      while (!signal.aborted) {
        const batch = await api.pollProvider({ waitMs: 25000 });
        for (const call of batch.calls) {
          signal.throwIfAborted(); let resultJson = '', errorCode = '';
          try { resultJson = JSON.stringify(await dispatch(call.operation, call.inputJson)); }
          catch { errorCode = 'DESIGN_OPERATION_FAILED'; }
          signal.throwIfAborted(); await api.completeProvider({ callId: call.callId, resultJson, errorCode });
        }
      }
    } finally { await api.unregisterProvider({ targetRef }).catch(() => undefined); }
  }
  void serve().catch(error => { if (!signal.aborted) console.error('[design-library]', error instanceof Error ? error.message : String(error)); });
  return () => controller.abort();
}
