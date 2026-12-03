import { describe, expect, it } from 'vitest';
import { waitingOn, type ChainShot } from './chain';

const shot = (n: number, over: Partial<ChainShot> = {}): ChainShot => ({
  id: `s${n}`, scene_id: 'sc', order_key: `a${n}`, folder_name: `SH0${n}`, chain_prev: false, status: 'ready_to_generate', ...over,
});

describe('waitingOn (W23, C11)', () => {
  it('waits for the previous shot while it is not approved', () => {
    const all = [shot(1), shot(2, { chain_prev: true })];
    expect(waitingOn(all[1]!, all)).toBe('SH01');
  });
  it('does not wait once the previous shot is approved', () => {
    const all = [shot(1, { status: 'approved' }), shot(2, { chain_prev: true })];
    expect(waitingOn(all[1]!, all)).toBeNull();
  });
  it('never waits when not chained, and the first shot never waits', () => {
    const all = [shot(1, { chain_prev: true }), shot(2)];
    expect(waitingOn(all[0]!, all)).toBeNull();
    expect(waitingOn(all[1]!, all)).toBeNull();
  });
  it('ignores shots of other scenes', () => {
    const all = [shot(1, { scene_id: 'other' }), shot(2, { chain_prev: true })];
    expect(waitingOn(all[1]!, all)).toBeNull();
  });
});
