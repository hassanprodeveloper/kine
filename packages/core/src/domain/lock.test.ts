// Look lock rules (04 §7, W14): exhaustive over (locked?, usage, take state).
import { describe, expect, it } from 'vitest';
import { canLock, canUnlock, lockedSheetMessage, lockedUseMessage, type LockTake } from './lock';

const take = (over: Partial<LockTake> = {}): LockTake => ({ status: 'ready', outputAssetId: 'as', cardLookId: 'L', deleted: false, ...over });
const err = (r: ReturnType<typeof canLock>) => (r.ok ? undefined : r.error);

describe('canLock', () => {
  it('locks an unlocked look with a ready sheet take of its own card', () => {
    expect(canLock({ id: 'L', locked: false }, take())).toEqual({ ok: true });
  });
  it.each(['waiting', 'submitting', 'generating', 'downloading', 'failed', 'paused', 'unknown', 'cancelled', 'lost'])('rejects a %s take', (status) => {
    expect(err(canLock({ id: 'L', locked: false }, take({ status })))?.code).toBe('invalid_request');
  });
  it('rejects a take without an asset, a deleted take, a missing take, and a take of another look', () => {
    expect(err(canLock({ id: 'L', locked: false }, take({ outputAssetId: null })))?.code).toBe('invalid_request');
    expect(err(canLock({ id: 'L', locked: false }, take({ deleted: true })))?.code).toBe('invalid_request');
    expect(err(canLock({ id: 'L', locked: false }, undefined))?.code).toBe('invalid_request');
    expect(err(canLock({ id: 'L', locked: false }, take({ cardLookId: 'other' })))?.code).toBe('invalid_request');
  });
  it('rejects an already locked look with `locked`', () => {
    expect(err(canLock({ id: 'L', locked: true }, take()))?.code).toBe('locked');
  });
});

describe('canUnlock (W14)', () => {
  it('allows only when no shot and no approved scene uses the look', () => {
    expect(canUnlock({ shots: 0, scenes: 0 })).toEqual({ ok: true });
    expect(err(canUnlock({ shots: 2, scenes: 0 }))?.code).toBe('locked');
    expect(err(canUnlock({ shots: 0, scenes: 1 }))?.code).toBe('locked');
    expect(err(canUnlock({ shots: 1, scenes: 3 }))?.code).toBe('locked');
  });
  it('names the reason and the next step', () => {
    expect(err(canUnlock({ shots: 2, scenes: 0 }))?.message).toMatch(/2 shots.*another look/);
    expect(err(canUnlock({ shots: 1, scenes: 0 }))?.message).toMatch(/1 shot\b/);
    expect(err(canUnlock({ shots: 0, scenes: 1 }))?.message).toMatch(/1 approved scene\b.*add a new variant/);
    expect(err(canUnlock({ shots: 1, scenes: 2 }))?.message).toMatch(/1 shot and 2 approved scenes.*add a new variant/);
  });
});

describe('lockedSheetMessage', () => {
  it('suggests unlocking only when nothing uses the look, otherwise a new variant', () => {
    expect(lockedSheetMessage({ shots: 0, scenes: 0 })).toBe('Unlock or edit the look to create a new one.');
    expect(lockedSheetMessage({ shots: 0, scenes: 1 })).toBe('The look is locked and used by 1 approved scene. Add a new variant to change the sheet.');
    expect(lockedSheetMessage({ shots: 1, scenes: 2 })).toBe('The look is locked and used by 1 shot and 2 approved scenes. Add a new variant to change the sheet.');
  });
});

describe('lockedUseMessage', () => {
  it('describes what uses the look', () => {
    expect(lockedUseMessage({ shots: 3, scenes: 0 })).toBe('3 shots');
    expect(lockedUseMessage({ shots: 0, scenes: 2 })).toBe('2 approved scenes');
    expect(lockedUseMessage({ shots: 1, scenes: 1 })).toBe('1 shot and 1 approved scene');
  });
});
