import { createContext, useContext } from 'react';
import type {
  NimiAppScope,
  NimiAppSessionSnapshot,
  NimiShellElement,
  NimiShellSlotState,
} from '@nimiplatform/app-shell';

export const AI_SLOTS = {
  main: 'main',
  image: 'image',
  locate: 'locate',
} as const;

export type AiSlotId = (typeof AI_SLOTS)[keyof typeof AI_SLOTS];

export type SlotStatesMap = Readonly<Record<AiSlotId, NimiShellSlotState | null>>;

export interface NimiShellContextValue {
  readonly shell: NimiShellElement | null;
  readonly scope: NimiAppScope | null;
  readonly viewKey: string | null;
  readonly snapshot: NimiAppSessionSnapshot | null;
  readonly slots: SlotStatesMap;
  readonly openModelDrawer: (slotId?: AiSlotId) => void;
}

export const EMPTY_SLOTS: SlotStatesMap = {
  main: null,
  image: null,
  locate: null,
};

export const NimiShellContext = createContext<NimiShellContextValue>({
  shell: null,
  scope: null,
  viewKey: null,
  snapshot: null,
  slots: EMPTY_SLOTS,
  openModelDrawer: () => {},
});

export function useNimiShell(): NimiShellContextValue {
  return useContext(NimiShellContext);
}
