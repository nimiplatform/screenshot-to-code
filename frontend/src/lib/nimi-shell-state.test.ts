import type { NimiAppScope, NimiAppSessionSnapshot } from '@nimiplatform/app-shell';
import {
  applyShellRevoked,
  applyShellScopeChange,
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

function signedInSnapshot(scope: NimiAppScope | null, viewKey: string, pendingRevocation = false): NimiAppSessionSnapshot {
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
    pendingRevocation,
    webView: { viewKey, scope },
  };
}

function signedOutSnapshot(reason?: 'manual-disconnect' | 'signed-out'): NimiAppSessionSnapshot {
  return {
    identity: { status: 'signed-out' },
    runtime: { status: 'disconnected', ...(reason ? { reason } : {}) },
    busy: 'none',
    issue: null,
    pendingRevocation: false,
    webView: null,
  };
}

describe('nimi-shell 0.27 retained/reason session state', () => {
  test('starts cleanly in guest mode and preserves guest work on first sign-in', () => {
    const guest = initialShellSessionState(signedOutSnapshot());
    expect(guest).toEqual({
      scope: null,
      viewKey: null,
      boundAccountViewKey: null,
      revokedLatch: false,
      workspaceEpoch: 0,
    });

    const scopeA = makeScope('acct-a');
    const connected = applyShellScopeChange(
      guest,
      { scope: scopeA, viewKey: 'acct-a', retained: false, reason: 'connected' },
      signedInSnapshot(scopeA, 'acct-a'),
    );
    expect(connected.scope).toBe(scopeA);
    expect(connected.viewKey).toBe('acct-a');
    expect(connected.workspaceEpoch).toBe(0);
    expect(connected.revokedLatch).toBe(false);
  });

  test('preserves workspace and viewKey across transient disconnect and same-account reconnect', () => {
    const scopeA1 = makeScope('acct-a');
    const connected = initialShellSessionState(signedInSnapshot(scopeA1, 'acct-a'));

    const disconnected = applyShellScopeChange(
      connected,
      { scope: null, viewKey: 'acct-a', retained: true, reason: 'transient-disconnect' },
      signedInSnapshot(null, 'acct-a'),
    );
    expect(disconnected.scope).toBeNull();
    expect(disconnected.viewKey).toBe('acct-a');
    expect(disconnected.workspaceEpoch).toBe(0);

    const scopeA2 = makeScope('acct-a');
    const reconnected = applyShellScopeChange(
      disconnected,
      { scope: scopeA2, viewKey: 'acct-a', retained: true, reason: 'connected' },
      signedInSnapshot(scopeA2, 'acct-a'),
    );
    expect(reconnected.scope).toBe(scopeA2);
    expect(reconnected.workspaceEpoch).toBe(0);
  });

  test('clears private state once on revocation and clears revokedLatch on explicit signed-out', () => {
    const scopeA = makeScope('acct-a');
    const connected = initialShellSessionState(signedInSnapshot(scopeA, 'acct-a'));

    // nimi:revoked fires first
    const revoked = applyShellRevoked(connected);
    expect(revoked.scope).toBeNull();
    expect(revoked.viewKey).toBeNull();
    expect(revoked.revokedLatch).toBe(true);
    expect(revoked.workspaceEpoch).toBe(1);

    // nimi:scope-change(reason: 'revoked') follows without double-incrementing workspaceEpoch
    const revokedScopeEvent = applyShellScopeChange(
      revoked,
      { scope: null, viewKey: null, retained: false, reason: 'revoked' },
      signedOutSnapshot(),
    );
    expect(revokedScopeEvent.revokedLatch).toBe(true);
    expect(revokedScopeEvent.workspaceEpoch).toBe(1);

    // Non-explicit signed-out state-change while revoked keeps revokedLatch set
    const stillRevoked = applyShellStateChange(revokedScopeEvent, signedOutSnapshot());
    expect(stillRevoked.revokedLatch).toBe(true);
    expect(stillRevoked.scope).toBeNull();

    // Explicit signed-out state-change (runtime.reason === 'signed-out') clears revokedLatch
    const afterExplicitSignOut = applyShellStateChange(stillRevoked, signedOutSnapshot('signed-out'));
    expect(afterExplicitSignOut.revokedLatch).toBe(false);
    expect(afterExplicitSignOut.scope).toBeNull();
    expect(afterExplicitSignOut.workspaceEpoch).toBe(1);

    // Explicit signed-out via scope-change also clears revokedLatch
    const afterScopeSignOut = applyShellScopeChange(
      revoked,
      { scope: null, viewKey: null, retained: false, reason: 'signed-out' },
      signedOutSnapshot('signed-out'),
    );
    expect(afterScopeSignOut.revokedLatch).toBe(false);
    expect(afterScopeSignOut.scope).toBeNull();
  });

  test('clears private state on explicit signed-out from active session', () => {
    const scopeA = makeScope('acct-a');
    const connected = initialShellSessionState(signedInSnapshot(scopeA, 'acct-a'));

    const signedOut = applyShellScopeChange(
      connected,
      { scope: null, viewKey: null, retained: false, reason: 'signed-out' },
      signedOutSnapshot('signed-out'),
    );
    expect(signedOut.scope).toBeNull();
    expect(signedOut.viewKey).toBeNull();
    expect(signedOut.boundAccountViewKey).toBeNull();
    expect(signedOut.revokedLatch).toBe(false);
    expect(signedOut.workspaceEpoch).toBe(1);
  });

  test('clears private state on cross-account viewKey switch (direct and after manual disconnect)', () => {
    const scopeA = makeScope('acct-a');
    const connectedA = initialShellSessionState(signedInSnapshot(scopeA, 'acct-a'));

    const scopeB = makeScope('acct-b');
    const switchedDirect = applyShellScopeChange(
      connectedA,
      { scope: scopeB, viewKey: 'acct-b', retained: false, reason: 'connected' },
      signedInSnapshot(scopeB, 'acct-b'),
    );
    expect(switchedDirect.scope).toBe(scopeB);
    expect(switchedDirect.viewKey).toBe('acct-b');
    expect(switchedDirect.workspaceEpoch).toBe(1);

    // Manual disconnect preserves current workspace, then switching to Account C clears private state
    const manualDisc = applyShellScopeChange(
      switchedDirect,
      { scope: null, viewKey: null, retained: false, reason: 'manual-disconnect' },
      {
        ...signedInSnapshot(null, 'acct-b'),
        runtime: { status: 'disconnected', reason: 'manual-disconnect' },
        webView: null,
      },
    );
    expect(manualDisc.scope).toBeNull();
    expect(manualDisc.workspaceEpoch).toBe(1);
    expect(manualDisc.boundAccountViewKey).toBe('acct-b');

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
