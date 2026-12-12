import { createContext, useContext } from 'react';
import type { NimiAppScope } from '@nimiplatform/app-shell';
import type { EvalModelSlot } from './run-evaluation';

export interface NimiShellContextValue {
  readonly scope: NimiAppScope | null;
  readonly viewKey: string | null;
  readonly models: readonly EvalModelSlot[] | null;
  readonly openModelDrawer: () => void;
}

export const NimiShellContext = createContext<NimiShellContextValue | null>(null);

export function useNimiShell(): NimiShellContextValue {
  const value = useContext(NimiShellContext);
  if (!value) throw new Error('The editor requires its app shell.');
  return value;
}
