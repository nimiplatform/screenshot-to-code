import type {
  NimiAppScope,
  NimiAppSessionSnapshot,
  NimiScopeChangeReason,
} from '@nimiplatform/app-shell';

export interface ShellScopeChangeDetail {
  readonly scope: NimiAppScope | null;
  readonly viewKey: string | null;
  readonly retained: boolean;
  readonly reason: NimiScopeChangeReason;
}

export interface ShellSessionState {
  readonly scope: NimiAppScope | null;
  readonly viewKey: string | null;
  readonly boundAccountViewKey: string | null;
  readonly revokedLatch: boolean;
  readonly workspaceEpoch: number;
}

function isExplicitSignedOutSnapshot(snapshot: NimiAppSessionSnapshot): boolean {
  return (
    snapshot.identity.status === 'signed-out'
    && !snapshot.pendingRevocation
    && snapshot.runtime.status === 'disconnected'
    && snapshot.runtime.reason === 'signed-out'
  );
}

export function initialShellSessionState(
  snapshot: NimiAppSessionSnapshot | null | undefined,
): ShellSessionState {
  if (!snapshot) {
    return {
      scope: null,
      viewKey: null,
      boundAccountViewKey: null,
      revokedLatch: false,
      workspaceEpoch: 0,
    };
  }
  if (snapshot.pendingRevocation) {
    return {
      scope: null,
      viewKey: null,
      boundAccountViewKey: null,
      revokedLatch: true,
      workspaceEpoch: 0,
    };
  }
  if (snapshot.identity.status === 'signed-in') {
    const scope = snapshot.runtime.status === 'connected'
      ? snapshot.runtime.scope
      : snapshot.webView?.scope ?? null;
    const viewKey = snapshot.webView?.viewKey ?? scope?.viewKey ?? null;
    return {
      scope,
      viewKey,
      boundAccountViewKey: viewKey,
      revokedLatch: false,
      workspaceEpoch: 0,
    };
  }
  return {
    scope: null,
    viewKey: null,
    boundAccountViewKey: null,
    revokedLatch: false,
    workspaceEpoch: 0,
  };
}

export function applyShellRevoked(state: ShellSessionState): ShellSessionState {
  const hasPrivateState = state.boundAccountViewKey !== null || state.scope !== null;
  return {
    scope: null,
    viewKey: null,
    boundAccountViewKey: null,
    revokedLatch: true,
    workspaceEpoch: hasPrivateState ? state.workspaceEpoch + 1 : state.workspaceEpoch,
  };
}

export function applyShellScopeChange(
  state: ShellSessionState,
  detail: ShellScopeChangeDetail,
  snapshot?: NimiAppSessionSnapshot | null,
): ShellSessionState {
  if (detail.reason === 'revoked' || snapshot?.pendingRevocation) {
    return applyShellRevoked(state);
  }

  if (detail.reason === 'signed-out') {
    const hasPrivateState = state.boundAccountViewKey !== null || state.scope !== null;
    return {
      scope: null,
      viewKey: null,
      boundAccountViewKey: null,
      revokedLatch: false,
      workspaceEpoch: hasPrivateState ? state.workspaceEpoch + 1 : state.workspaceEpoch,
    };
  }

  if (detail.reason === 'connected') {
    const nextViewKey = detail.viewKey ?? detail.scope?.viewKey ?? null;
    const crossAccountSwitch =
      state.boundAccountViewKey !== null
      && nextViewKey !== null
      && nextViewKey !== state.boundAccountViewKey;
    return {
      scope: detail.scope,
      viewKey: nextViewKey,
      boundAccountViewKey: nextViewKey ?? state.boundAccountViewKey,
      revokedLatch: false,
      workspaceEpoch: crossAccountSwitch ? state.workspaceEpoch + 1 : state.workspaceEpoch,
    };
  }

  if (state.revokedLatch) {
    return {
      ...state,
      scope: null,
      viewKey: null,
    };
  }

  if (detail.reason === 'transient-disconnect') {
    return {
      ...state,
      scope: null,
      viewKey: detail.retained ? (detail.viewKey ?? state.viewKey) : detail.viewKey,
    };
  }

  if (detail.reason === 'manual-disconnect') {
    return {
      ...state,
      scope: null,
      viewKey: null,
    };
  }

  // reason === 'session-changed'
  if (detail.retained) {
    return {
      ...state,
      scope: detail.scope,
      viewKey: detail.viewKey ?? state.viewKey,
    };
  }
  const clearedOldAccount =
    state.boundAccountViewKey !== null && detail.viewKey !== state.boundAccountViewKey;
  return {
    scope: detail.scope,
    viewKey: detail.viewKey,
    boundAccountViewKey: detail.viewKey,
    revokedLatch: false,
    workspaceEpoch: clearedOldAccount ? state.workspaceEpoch + 1 : state.workspaceEpoch,
  };
}

export function applyShellStateChange(
  state: ShellSessionState,
  snapshot: NimiAppSessionSnapshot | null | undefined,
): ShellSessionState {
  if (!snapshot) return state;
  if (snapshot.pendingRevocation) {
    return applyShellRevoked(state);
  }
  if (isExplicitSignedOutSnapshot(snapshot)) {
    const hasPrivateState = state.boundAccountViewKey !== null || state.scope !== null;
    return {
      scope: null,
      viewKey: null,
      boundAccountViewKey: null,
      revokedLatch: false,
      workspaceEpoch: hasPrivateState ? state.workspaceEpoch + 1 : state.workspaceEpoch,
    };
  }

  if (state.revokedLatch) {
    if (snapshot.identity.status === 'signed-in' && snapshot.runtime.status === 'connected') {
      const nextScope = snapshot.runtime.scope;
      const nextViewKey = snapshot.webView?.viewKey ?? nextScope.viewKey;
      const crossAccountSwitch =
        state.boundAccountViewKey !== null && nextViewKey !== state.boundAccountViewKey;
      return {
        scope: nextScope,
        viewKey: nextViewKey,
        boundAccountViewKey: nextViewKey,
        revokedLatch: false,
        workspaceEpoch: crossAccountSwitch ? state.workspaceEpoch + 1 : state.workspaceEpoch,
      };
    }
    return {
      ...state,
      scope: null,
      viewKey: null,
    };
  }

  if (snapshot.identity.status === 'signed-in') {
    const nextScope = snapshot.runtime.status === 'connected'
      ? snapshot.runtime.scope
      : snapshot.webView?.scope ?? null;
    const nextViewKey = snapshot.webView?.viewKey ?? nextScope?.viewKey ?? null;
    const crossAccountSwitch =
      state.boundAccountViewKey !== null
      && nextViewKey !== null
      && nextViewKey !== state.boundAccountViewKey;
    return {
      scope: nextScope,
      viewKey: nextViewKey,
      boundAccountViewKey: nextViewKey ?? state.boundAccountViewKey,
      revokedLatch: false,
      workspaceEpoch: crossAccountSwitch ? state.workspaceEpoch + 1 : state.workspaceEpoch,
    };
  }

  if (snapshot.identity.status === 'signed-out') {
    const hasPrivateState = state.boundAccountViewKey !== null || state.scope !== null;
    if (hasPrivateState) {
      return {
        scope: null,
        viewKey: null,
        boundAccountViewKey: null,
        revokedLatch: false,
        workspaceEpoch: state.workspaceEpoch + 1,
      };
    }
    return {
      ...state,
      scope: null,
      viewKey: null,
    };
  }

  return {
    ...state,
    scope: null,
  };
}
