import type { NimiAppScope } from '@nimiplatform/kit/auth/app';
import { designLibrary, LIBRARY_ID, operations, parseDesignSystem, type DesignSystemPayload } from '../../../src-electron/design-library';

export type { DesignSystemPayload };
export const NEW_DESIGN_SYSTEM_CONTENT = '';

export function createDesignSystemsClient(scope: NimiAppScope, carrier: 'desktop' | 'web') {
  if (carrier === 'desktop') return designLibrary(scope.client.storage.assets, scope.signal);
  const { signal, client: { integration } } = scope;
  async function call(operation: string, input: object): Promise<unknown> {
    signal.throwIfAborted();
    const targets = (await integration.listCatalog()).filter(row => row.integrationId === LIBRARY_ID && row.available && row.permittedOperations.includes(operation));
    if (targets.length !== 1) throw new Error(targets.length ? 'Select a single desktop design library in Home.' : 'Open the desktop editor and allow its design library in Home.');
    signal.throwIfAborted();
    let result = await integration.invoke({ targetRef: targets[0].targetRef, operation, inputJson: JSON.stringify(input) });
    while (result.status === 'accepted') {
      await new Promise(resolve => setTimeout(resolve, 200)); signal.throwIfAborted();
      result = await integration.getCall({ callId: result.callId });
    }
    signal.throwIfAborted();
    if (result.status !== 'completed') throw new Error(result.errorCode || `Design request ${result.status}.`);
    return JSON.parse(result.resultJson);
  }
  return {
    async fetchDesignSystems() {
      const result = await call(operations.list, {});
      if (!result || typeof result !== 'object' || !('records' in result) || !Array.isArray(result.records)) throw new Error('Invalid design library response.');
      return result.records.map(parseDesignSystem);
    },
    async createDesignSystem(payload: DesignSystemPayload) { return parseDesignSystem(await call(operations.create, payload)); },
    async updateDesignSystem(id: string, changes: Partial<DesignSystemPayload>) {
      if (typeof changes.name !== 'string' || typeof changes.content !== 'string') throw new Error('Supply both the revised name and instructions.');
      return parseDesignSystem(await call(operations.update, { id, ...changes }));
    },
    async deleteDesignSystem(id: string) {
      const result = await call(operations.remove, { id });
      if (!result || typeof result !== 'object' || !('removed' in result) || result.removed !== true) throw new Error('Deletion was not confirmed.');
    },
  };
}
