// Look lock rules (04 §7, Q-2-3, Q-2-26): exhaustive over (locked?, used?, take state).
import { describe, expect, it } from 'vitest';
import { canLock, canUnlock, planLookEdit, type LockTake } from './lock';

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

describe('canUnlock', () => {
  it('allows only when no shot uses the look', () => {
    expect(canUnlock(0)).toEqual({ ok: true });
    const e = err(canUnlock(2));
    expect(e?.code).toBe('locked');
    expect(e?.message).toMatch(/2 shots/);
    expect(err(canUnlock(1))?.message).toMatch(/1 shot\b/);
  });
});

describe('planLookEdit (locked? x used? x change)', () => {
  const cases: [boolean, number, { name?: boolean; description?: boolean; sheet?: boolean }, string][] = [];
  for (const locked of [false, true])
    for (const used of [0, 3]) {
      cases.push([locked, used, {}, 'in_place']);
      cases.push([locked, used, { name: true }, 'in_place']);
      cases.push([locked, used, { description: true }, locked && used > 0 ? 'derive' : 'in_place']);
      cases.push([locked, used, { description: true, name: true }, locked && used > 0 ? 'derive' : 'in_place']);
      cases.push([locked, used, { sheet: true }, locked && used > 0 ? 'reject' : 'in_place']);
    }
  it.each(cases)('locked=%s used=%s patch=%j -> %s', (locked, used, patch, kind) => {
    expect(planLookEdit({ locked }, used, patch).kind).toBe(kind);
  });
  it('the reject names the using shots', () => {
    const p = planLookEdit({ locked: true }, 2, { sheet: true });
    expect(p.kind === 'reject' && p.error.code).toBe('locked');
    expect(p.kind === 'reject' && p.error.message).toMatch(/2 shots/);
  });
});
