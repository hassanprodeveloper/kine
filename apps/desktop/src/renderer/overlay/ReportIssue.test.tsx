import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Issue } from '@kine/schema';
import { ReportIssueView, estimateLabel, issueEditsFor, pinFromClick, pinFromTime, pinLabel, tickedIds, type ReportIssueViewProps } from './ReportIssue';

const issue = (id: string, likelyCause: Issue['likelyCause'], description: string): Issue => ({
  id, takeId: 't1', cardKind: 'shot_video', modelId: 'm', subjectIds: [], category: 'composition', severity: 'low', description, fixInstruction: null,
  likelyCause, source: 'user', note: 'n', pin: null, resolvedByTakeId: null, lessonId: null, createdAt: 1,
});
const base: ReportIssueViewProps = {
  step: 'write', note: '', onNote: () => undefined, pin: null, onClearPin: () => undefined, canPinTime: true, onPinTime: () => undefined,
  issues: [], descriptions: {}, onDescription: () => undefined, off: new Set(), onToggle: () => undefined, estimate: null,
  withoutLessons: false, onWithoutLessons: () => undefined, busy: false, error: null, onAnalyse: () => undefined, onRegenerate: () => undefined, onCancel: () => undefined,
};
const html = (over: Partial<ReportIssueViewProps>): string => renderToStaticMarkup(<ReportIssueView {...base} {...over} />);

describe('report issue helpers', () => {
  it('pins a click inside the image (clamped 0..1) and a video time in ms', () => {
    expect(pinFromClick({ left: 10, top: 20, width: 200, height: 100 }, 110, 70)).toEqual({ x: 0.5, y: 0.5 });
    expect(pinFromClick({ left: 0, top: 0, width: 10, height: 10 }, 50, -5)).toEqual({ x: 1, y: 0 });
    expect(pinFromTime(1.2345)).toEqual({ frameMs: 1235 });
    expect(pinLabel({ frameMs: 1500 })).toBe('Pinned at 1.5 s');
  });
  it('ticked ids leave out the unticked ones; the estimate shows credits and usd', () => {
    expect(tickedIds([{ id: 'a' }, { id: 'b' }], new Set(['a']))).toEqual(['b']);
    expect(estimateLabel({ credits: 12, usd: 0.6 })).toBe('About 12 credits (≈ $0.60)');
    expect(estimateLabel({ credits: 3 })).toBe('About 3 credits');
  });

  it('edits are sent only for ticked issues whose text changed', () => {
    const a = issue('a', 'prompt', 'six legs');
    const b = issue('b', 'prompt', 'blurry');
    const c = issue('c', 'prompt', 'dark');
    expect(issueEditsFor([a, b, c], new Set(['c']), { a: 'four legs', b: 'blurry', c: 'brighter' })).toEqual([{ issueId: 'a', note: 'four legs' }]);
    expect(issueEditsFor([a], new Set(), {})).toEqual([]);
  });
});

describe('ReportIssueView', () => {
  it('writes a note in the area field; Analyse waits for a note', () => {
    expect(html({})).toContain('k-input--area');
    expect(html({})).toMatch(/<button[^>]*disabled[^>]*>Analyse/);
    expect(html({ note: 'Ali is wrong' })).not.toMatch(/<button[^>]*disabled[^>]*>Analyse/);
  });
  it('shows an indeterminate progress while Claude looks', () => {
    const out = html({ step: 'analysing', note: 'x' });
    expect(out).toContain('role="progressbar"');
    expect(out).toContain('data-indeterminate="true"');
    expect(out).toContain('Claude is looking at it…');
  });
  it('lists the issues, the estimate and the lessons switch; a random cause adds the re-roll note', () => {
    const out = html({ step: 'review', issues: [issue('a', 'prompt', 'Jacket changes'), issue('b', 'random', 'Flicker')], estimate: { credits: 12 } });
    expect(out).toContain('Jacket changes');
    expect(out).toContain('About 12 credits');
    expect(out).toContain('Revise without lessons');
    expect(out).toContain('A plain re-roll may be enough');
    expect(html({ step: 'review', issues: [issue('a', 'prompt', 'Jacket')] })).not.toContain('A plain re-roll');
  });
  it('Regenerate is off when every issue is unticked', () => {
    const out = html({ step: 'review', issues: [issue('a', 'prompt', 'x')], off: new Set(['a']) });
    expect(out).toMatch(/<button[^>]*disabled[^>]*>Regenerate/);
  });
});

describe('remember this for this film (S21-T07)', () => {
  it('shows the button on an issue with no lesson yet, when a handler is given', () => {
    const open = html({ step: 'review', issues: [issue('i1', 'prompt', 'x')], onRemember: () => undefined });
    expect(open).toContain('Remember this for this film');
    expect(html({ step: 'review', issues: [issue('i1', 'prompt', 'x')] })).not.toContain('Remember this for this film');
    expect(html({ step: 'review', issues: [{ ...issue('i1', 'prompt', 'x'), lessonId: 'l1' }], onRemember: () => undefined })).not.toContain('Remember this for this film');
  });
});
