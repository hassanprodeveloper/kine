import { describe, expect, it } from 'vitest';
import { assertWithinBudgets, BUDGETS, metric } from './budgets';

describe('perf budgets', () => {
  it('passes when every metric is within its budget', () => {
    expect(() => assertWithinBudgets([metric('open', BUDGETS.openMs, 'ms', BUDGETS.openMs), metric('frame', 10, 'ms', BUDGETS.frameP95Ms)])).not.toThrow();
  });
  it.each([
    ['pan frame interval p95', BUDGETS.frameP95Ms + 0.1, 'ms', BUDGETS.frameP95Ms],
    ['nodes re-rendered by one update', 2, 'nodes', BUDGETS.cardRerenders],
    ['applyFrame 200 ids', 4.5, 'ms', BUDGETS.applyFrame200Ms],
    ['input latency', 60, 'ms', BUDGETS.inputLatencyMs],
    ['open project', 1600, 'ms', BUDGETS.openMs],
    ['overlay open', 200, 'ms', BUDGETS.overlayMs],
  ])('fails naming %s', (name, value, unit, budget) => {
    expect(() => assertWithinBudgets([metric(name, value, unit, budget)])).toThrow(name);
  });
  it('fails on NaN', () => {
    expect(() => assertWithinBudgets([metric('nan', NaN, 'ms', 1)])).toThrow('nan');
  });
});
