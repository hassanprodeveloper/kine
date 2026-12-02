import { afterEach, describe, expect, it, vi } from 'vitest';
import { createKineStore } from './index';
import { clearSheetDraft, selectSheetDraft, writeSheetPrompt } from './sheet-drafts';

const command = vi.fn();
vi.mock('../kine', () => ({ getKine: () => ({ command }) }));

afterEach(() => command.mockReset());

describe('sheet drafts (DL-85)', () => {
  it('owns the writePrompt promise: writing, then ready with the prompt; a second call while writing is ignored', async () => {
    const store = createKineStore();
    let resolve!: (v: { prompt: string }) => void;
    command.mockReturnValue(new Promise((r) => (resolve = r)));
    const p = writeSheetPrompt('P', 'L', 'm1', store);
    void writeSheetPrompt('P', 'L', 'm1', store);
    expect(selectSheetDraft(store.getState(), 'L')).toMatchObject({ status: 'writing', modelId: 'm1' });
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledWith('sheet.writePrompt', { lookId: 'L', referenceAssetIds: [], skillIds: [], description: '', modelId: 'm1' }, 'project:P');
    resolve({ prompt: 'Written' });
    await p;
    expect(selectSheetDraft(store.getState(), 'L')).toMatchObject({ status: 'ready', prompt: 'Written' });
    clearSheetDraft('L', store);
    expect(selectSheetDraft(store.getState(), 'L').status).toBe('idle');
  });

  it('a failure becomes status error with its message', async () => {
    const store = createKineStore();
    command.mockRejectedValue(new Error('Claude is not signed in. Sign in, then try again.'));
    await writeSheetPrompt('P', 'L', 'm1', store);
    expect(selectSheetDraft(store.getState(), 'L')).toMatchObject({ status: 'error', error: 'Claude is not signed in. Sign in, then try again.' });
  });
});
