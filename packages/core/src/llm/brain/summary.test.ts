// FB2-T04a: the journal summary a new session starts from (spec 18 §4.4): built by code, ≤ 2,000 characters.
import { describe, expect, it } from 'vitest';
import { journalSummary } from './summary';

describe('journalSummary', () => {
  it('is empty with no turns', () => {
    expect(journalSummary([])).toBe('');
  });

  it('lists one line per step, newest step first, from the most recent output', () => {
    const s = journalSummary([
      { step: 'a.step', createdAt: 1, output: { n: 1 } },
      { step: 'b.step', createdAt: 2, output: { n: 2 } },
      { step: 'a.step', createdAt: 3, output: { n: 3 } },
    ]);
    expect(s).toBe('# Earlier decisions in this film\n- a.step: {"n":3}\n- b.step: {"n":2}');
  });

  it('skips brain.* turns', () => {
    const s = journalSummary([{ step: 'brain.rebuild', createdAt: 1, output: { x: 1 } }, { step: 'a', createdAt: 2, output: 1 }]);
    expect(s).not.toContain('brain.');
  });

  it('stays within 2,000 characters on a 50-turn journal and drops the oldest lines', () => {
    const turns = Array.from({ length: 50 }, (_, i) => ({ step: `step.${i}`, createdAt: i, output: { text: 'x'.repeat(100), i } }));
    const s = journalSummary(turns);
    expect(s.length).toBeLessThanOrEqual(2000);
    const lines = s.split('\n').slice(1);
    expect(lines[0]).toContain('step.49');
    expect(lines.length).toBeLessThan(50);
    expect(s).not.toContain('step.0:');
  });

  it('truncates a single over-long line with an ellipsis', () => {
    const s = journalSummary([{ step: 'big', createdAt: 1, output: 'y'.repeat(5000) }]);
    expect(s.length).toBeLessThanOrEqual(2000);
    expect(s.endsWith('…')).toBe(true);
  });
});
