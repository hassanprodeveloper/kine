import { describe, expect, it } from 'vitest';
import { openingViewFor, parseView } from './view';

const RAW = import.meta.glob('../../../../tests/visual/regions/*.view.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const FIVE = ['canvas-full-pipeline', 'canvas-app-view', 'scene-review', 'scene-approve-confirm', 'scene-approved'];

describe('opening view from the view files (PLAN.final §3 rule 7)', () => {
  it('parses the view line', () => {
    expect(parseView('view -1604 -150\npane 240 44 880 828\n')).toEqual({ x: -1604, y: -150 });
    expect(parseView('pane 0 0 1 1\n')).toBeNull();
  });

  it.each(FIVE)('%s opens at the view line of its file', (name) => {
    const file = Object.entries(RAW).find(([p]) => p.endsWith(`/${name}.view.txt`))?.[1] ?? '';
    const want = parseView(file);
    expect(want).not.toBeNull();
    expect(openingViewFor(name)).toEqual(want);
  });

  it('the measured values are the reference pans', () => {
    expect(openingViewFor('canvas-full-pipeline')).toEqual({ x: 60, y: 80 });
    expect(openingViewFor('canvas-app-view')).toEqual({ x: -1604, y: -150 });
    for (const s of ['scene-review', 'scene-approve-confirm', 'scene-approved']) expect(openingViewFor(s)).toEqual({ x: -1100, y: 60 });
  });

  it('a name with no file gets 60,80', () => {
    for (const s of ['canvas-node-spec', 'home-a-history', 'nope']) expect(openingViewFor(s)).toEqual({ x: 60, y: 80 });
  });
});
