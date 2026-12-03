// Generate-sheet drafts (DL-85, S12-T04), keyed by `lookId`. The store owns the `sheet.writePrompt` promise, so closing the
// dialog keeps Claude writing and reopening shows the same state; `sheet.generate` (sent by the panel) clears the draft.
import type { StoreApi } from 'zustand/vanilla';
import { getKine } from '../kine';
import { kineStore } from './index';
import type { KineState } from './types';

export type SheetDraftStatus = 'idle' | 'writing' | 'ready' | 'error';

export interface SheetDraft {
  description: string;
  /** null = the default (last used this session, else `defaults.imageModel` when usable, else the first usable). */
  modelId: string | null;
  prompt: string | null;
  status: SheetDraftStatus;
  error: string | null;
}

export const EMPTY_SHEET_DRAFT: SheetDraft = { description: '', modelId: null, prompt: null, status: 'idle', error: null };

/** The model of the last `sheet.generate` this session; the next dialog defaults to it (DL-85). */
let lastModelId: string | null = null;
export const lastSheetModelId = (): string | null => lastModelId;
export const rememberSheetModel = (id: string): void => {
  lastModelId = id;
};

export const selectSheetDraft = (s: KineState, lookId: string): SheetDraft => s.sheetDrafts[lookId] ?? EMPTY_SHEET_DRAFT;

export function patchSheetDraft(lookId: string, patch: Partial<SheetDraft>, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ sheetDrafts: { ...s.sheetDrafts, [lookId]: { ...selectSheetDraft(s, lookId), ...patch } } }));
}

export function clearSheetDraft(lookId: string, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ sheetDrafts: Object.fromEntries(Object.entries(s.sheetDrafts).filter(([id]) => id !== lookId)) }));
}

/** Starts `sheet.writePrompt` for the variant; a second call while one is running does nothing. */
export function writeSheetPrompt(projectId: string, lookId: string, modelId: string, store: StoreApi<KineState> = kineStore): Promise<void> {
  const { status, description } = selectSheetDraft(store.getState(), lookId);
  if (status === 'writing') return Promise.resolve();
  patchSheetDraft(lookId, { status: 'writing', error: null, modelId }, store);
  return getKine()
    .command('sheet.writePrompt', { lookId, referenceAssetIds: [], skillIds: [], description: description.trim(), modelId }, `project:${projectId}`)
    .then((r) => patchSheetDraft(lookId, { status: 'ready', prompt: r.prompt }, store))
    .catch((err: unknown) => patchSheetDraft(lookId, { status: 'error', error: err instanceof Error ? err.message : String(err) }, store));
}
