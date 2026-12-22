import type { NimiAppScope, NimiAppSessionSnapshot } from '@nimiplatform/app-shell';

export interface ShellSessionState {
  readonly scope: NimiAppScope | null;
  readonly viewKey: string | null;
  readonly owner: { readonly identityKey: string; readonly viewKey: string } | null;
  readonly workspaceEpoch: number;
}

export function applyShellStateChange(
  state: ShellSessionState,
  snapshot: NimiAppSessionSnapshot,
): ShellSessionState {
  const { identity, revoked, view } = snapshot;
  const signedIn = !revoked && identity.status === 'signed-in';
  const activeView = signedIn ? view : null;
  // A manual disconnect leaves the editor open but keeps its original owner.
  const owner = !signedIn ? null
    : activeView ? { identityKey: identity.viewKey, viewKey: activeView.viewKey }
    : state.owner?.identityKey === identity.viewKey ? state.owner : null;
  const changedOwner = state.owner !== null && (
    owner?.identityKey !== state.owner.identityKey || owner.viewKey !== state.owner.viewKey
  );
  return {
    scope: activeView?.scope ?? null,
    viewKey: activeView?.viewKey ?? null,
    owner,
    workspaceEpoch: state.workspaceEpoch + Number(changedOwner),
  };
}

export function initialShellSessionState(snapshot?: NimiAppSessionSnapshot): ShellSessionState {
  const guest = { scope: null, viewKey: null, owner: null, workspaceEpoch: 0 };
  return snapshot ? applyShellStateChange(guest, snapshot) : guest;
}
