import { describe, expect, it } from 'vitest';
import { comparePair } from './InspectorLive';

const t = (number: number, selected = false) => ({ id: `t${number}`, number, selected });

describe('comparePair: what Compare shows in the details panel', () => {
  it('needs two takes', () => {
    expect(comparePair([])).toBeNull();
    expect(comparePair([t(1, true)])).toBeNull();
  });
  it('the newest take against the selected one', () => {
    expect(comparePair([t(1, true), t(2)])).toEqual({ next: 't2', current: 't1' });
    expect(comparePair([t(1), t(2), t(3), t(2).selected ? t(2) : { ...t(2), selected: true }].slice(0, 3).map((x) => (x.number === 2 ? { ...x, selected: true } : x)))).toEqual({ next: 't3', current: 't2' });
  });
  it('the newest take against the one before it when the newest is selected', () => {
    expect(comparePair([t(1), t(2), t(3, true)])).toEqual({ next: 't3', current: 't2' });
  });
});
