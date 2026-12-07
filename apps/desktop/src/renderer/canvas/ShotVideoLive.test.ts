import { describe, expect, it } from 'vitest';
import { videoAction } from './ShotVideoLive';

describe('videoAction (DL-131): the main button of the details panel', () => {
  it('Generate for a card with no take, disabled while it waits for the previous shot', () => {
    expect(videoAction('', false, '')).toEqual({ label: 'Generate', what: 'generate', disabled: false });
    expect(videoAction('', false, 'SH03')?.disabled).toBe(true);
  });
  it('Retry for a failed attempt, Regenerate for a ready, cancelled or lost one', () => {
    expect(videoAction('failed', false, '')).toMatchObject({ label: 'Retry', what: 'retry' });
    for (const s of ['ready', 'cancelled', 'lost']) expect(videoAction(s, false, '')).toMatchObject({ label: 'Regenerate', what: 'generate' });
  });
  it('nothing while the card is busy or unknown', () => {
    for (const s of ['submitting', 'generating', 'downloading', 'paused', 'unknown']) expect(videoAction(s, false, '')).toBeNull();
  });
});
