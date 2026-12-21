import { createContext, useContext } from 'react';
import type { NimiAppScope, NimiShellElement } from '@nimiplatform/app-shell';
import type { GenerationModel } from '../types';

export interface NimiShellContextValue {
  readonly scope: NimiAppScope | null;
  readonly viewKey: string | null;
  readonly workspaceEpoch: number;
  readonly models: readonly GenerationModel[] | null;
  readonly shell: Pick<NimiShellElement, 'openCenter'> | null;
}

export const NimiShellContext = createContext<NimiShellContextValue | null>(null);

export function useNimiShell(): NimiShellContextValue {
  const value = useContext(NimiShellContext);
  if (!value) throw new Error('The editor requires its app shell.');
  return value;
}
