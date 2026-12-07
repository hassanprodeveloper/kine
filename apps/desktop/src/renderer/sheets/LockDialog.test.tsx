import { describe, expect, it } from 'vitest';
import { applyFrame, createKineStore } from '../store';
import { defaultTake } from './LockDialog';
import { readyTakes } from './select';
import { showRegisterIdentity } from './VariantSection';

const frame = (e: object[]) => ({ stream: 'project:p1' as never, fromSeq: 1, toSeq: 1, events: e as never[] });
const take = (id: string, status: string, n: number) => ({ type: 'take.upserted', entityId: id, data: { card_id: 'c1', status, number: n, output_asset_id: `a${n}` } });

describe('Lock dialog takes follow live take events', () => {
  it('a take that becomes ready while the dialog is open appears in its list', () => {
    const store = createKineStore();
    applyFrame(store, frame([take('t1', 'ready', 1), take('t2', 'running', 2)]));
    expect(readyTakes(store.getState().entities['takes'], 'c1').map((t) => t.id)).toEqual(['t1']);
    applyFrame(store, frame([take('t2', 'ready', 2)]));
    const takes = readyTakes(store.getState().entities['takes'], 'c1');
    expect(takes.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(defaultTake(takes, '', 't2')).toBe('t2');
    expect(defaultTake(takes, 't1', 't2')).toBe('t1');
    expect(defaultTake([], '', '')).toBe('');
  });
});

describe('Register identity', () => {
  it('is not offered without BytePlus access', () => {
    expect(showRegisterIdentity('character', true, 'none', false)).toBe(false);
    expect(showRegisterIdentity('character', true, 'none', true)).toBe(true);
    expect(showRegisterIdentity('character', true, 'active', true)).toBe(false);
    expect(showRegisterIdentity('character', false, 'none', true)).toBe(false);
    expect(showRegisterIdentity('location', true, 'none', true)).toBe(false);
  });
});
