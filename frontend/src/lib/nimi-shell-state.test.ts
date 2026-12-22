import type { NimiAppScope, NimiAppSessionSnapshot } from '@nimiplatform/app-shell';
import {
  applyShellStateChange,
  initialShellSessionState,
} from './nimi-shell-state';

function makeScope(viewKey: string): NimiAppScope {
  return {
    viewKey,
    signal: new AbortController().signal,
    features: { modelSettings: true } as NimiAppScope['features'],
    client: {} as NimiAppScope['client'],
  };
}

function signedInSnapshot(scope: NimiAppScope | null, viewKey: string): NimiAppSessionSnapshot {
  return {
    identity: {
      status: 'signed-in',
      user: { displayName: 'User', accountId: viewKey },
      viewKey,
      signal: new AbortController().signal,
    },
    runtime: scope
      ? { status: 'connected', scope }
      : { status: 'disconnected' },
    busy: 'none',
    issue: null,
    pendingRevocation: false,
    revoked: false,
    view: { viewKey, scope },
    webView: null,
  };
}

function signedOutSnapshot(reason?: 'manual-disconnect' | 'signed-out'): NimiAppSessionSnapshot {
  return {
    identity: { status: 'signed-out' },
    runtime: { status: 'disconnected', ...(reason ? { reason } : {}) },
    busy: 'none',
    issue: null,
    pendingRevocation: false,
    revoked: false,
    view: null,
    webView: null,
  };
}

describe('editor ownership from shell snapshots', () => {
  test('starts cleanly in guest mode and preserves guest work on first sign-in', () => {
    const guest = initialShellSessionState(signedOutSnapshot());
    expect(guest).toEqual({
      scope: null,
      viewKey: null,
      owner: null,
      workspaceEpoch: 0,
    });

    const scopeA = makeScope('acct-a');
    const connected = applyShellStateChange(
      guest,
      signedInSnapshot(scopeA, 'acct-a'),
    );
    expect(connected.scope).toBe(scopeA);
    expect(connected.viewKey).toBe('acct-a');
    expect(connected.workspaceEpoch).toBe(0);
  });

  test('preserves workspace and viewKey across transient disconnect and same-account reconnect', () => {
    const scopeA1 = makeScope('acct-a');
    const connected = initialShellSessionState(signedInSnapshot(scopeA1, 'acct-a'));

    const disconnected = applyShellStateChange(
      connected,
      signedInSnapshot(null, 'acct-a'),
    );
    expect(disconnected.scope).toBeNull();
    expect(disconnected.viewKey).toBe('acct-a');
    expect(disconnected.workspaceEpoch).toBe(0);

    const scopeA2 = makeScope('acct-a');
    const reconnected = applyShellStateChange(
      disconnected,
      signedInSnapshot(scopeA2, 'acct-a'),
    );
    expect(reconnected.scope).toBe(scopeA2);
    expect(reconnected.workspaceEpoch).toBe(0);
  });

  test('honors revocation at mount and clears private state only once for repeated notifications', () => {
    const active = signedInSnapshot(makeScope('connection-1'), 'acct-a');
    const revoked = { ...active, revoked: true, view: null };
    expect(initialShellSessionState(revoked).scope).toBeNull();
    const cleared = applyShellStateChange(initialShellSessionState(active), revoked);
    expect(cleared.scope).toBeNull();
    expect(cleared.viewKey).toBeNull();
    expect(cleared.workspaceEpoch).toBe(1);
    expect(applyShellStateChange(cleared, revoked)).toEqual(cleared);
    expect(applyShellStateChange(cleared, signedOutSnapshot('signed-out'))).toEqual(cleared);
  });

  test('never infers an admitted view from the runtime or a retired projection', () => {
    const active = signedInSnapshot(makeScope('connection-1'), 'acct-a');
    const state = initialShellSessionState({ ...active, view: null, webView: active.view });
    expect(state.viewKey).toBeNull();
    expect(state.scope).toBeNull();
  });

  test('clears private state on explicit signed-out from active session', () => {
    const scopeA = makeScope('acct-a');
    const connected = initialShellSessionState(signedInSnapshot(scopeA, 'acct-a'));

    const signedOut = applyShellStateChange(
      connected,
      signedOutSnapshot('signed-out'),
    );
    expect(signedOut.scope).toBeNull();
    expect(signedOut.viewKey).toBeNull();
    expect(signedOut.owner).toBeNull();
    expect(signedOut.workspaceEpoch).toBe(1);
  });

  test('clears private state on cross-account viewKey switch (direct and after manual disconnect)', () => {
    const scopeA = makeScope('acct-a');
    const connectedA = initialShellSessionState(signedInSnapshot(scopeA, 'acct-a'));

    const scopeB = makeScope('acct-b');
    const switchedDirect = applyShellStateChange(
      connectedA,
      signedInSnapshot(scopeB, 'acct-b'),
    );
    expect(switchedDirect.scope).toBe(scopeB);
    expect(switchedDirect.viewKey).toBe('acct-b');
    expect(switchedDirect.workspaceEpoch).toBe(1);

    // Manual disconnect preserves current workspace, then switching to Account C clears private state
    const manualDisc = applyShellStateChange(
      switchedDirect,
      {
        ...signedInSnapshot(null, 'acct-b'),
        runtime: { status: 'disconnected', reason: 'manual-disconnect' },
        view: null,
      },
    );
    expect(manualDisc.scope).toBeNull();
    expect(manualDisc.workspaceEpoch).toBe(1);
    expect(manualDisc.owner?.identityKey).toBe('acct-b');

    const newPc = signedInSnapshot(makeScope('connection-2'), 'acct-b');
    const moved = applyShellStateChange(manualDisc, {
      ...newPc,
      view: { viewKey: 'second-pc', scope: newPc.view!.scope },
    });
    expect(moved.workspaceEpoch).toBe(2);

    const scopeC = makeScope('acct-c');
    const switchedAfterManual = applyShellStateChange(
      manualDisc,
      signedInSnapshot(scopeC, 'acct-c'),
    );
    expect(switchedAfterManual.scope).toBe(scopeC);
    expect(switchedAfterManual.viewKey).toBe('acct-c');
    expect(switchedAfterManual.workspaceEpoch).toBe(2);
  });
});
