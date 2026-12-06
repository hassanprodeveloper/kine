import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { collectShotIssues, getShotSession, IssuesChip, IssuesList, issueSummary, runShotCheck, setSlotError, type ShotIssue } from './shot-issues';

const none = { cardId: '', takeId: '', state: '', approved: false };

describe('shot issues (DL-124)', () => {
  it('collects pre-flight, Check, frame failures and the stale chain, with a tone each', () => {
    const issues = collectShotIssues({
      preflight: [
        { ruleId: 'r1', severity: 'block', message: 'Too long' },
        { ruleId: 'r2', severity: 'warn', message: 'No style' },
      ],
      check: {
        ok: false,
        issues: [
          { type: 'context_conflict', severity: 'medium', note: 'Repeats the action', field: 'prompt' },
          { type: 'content_risk', severity: 'high', note: 'Risky' },
        ],
      },
      start: { ...none, cardId: 'k', state: 'failed', error: 'No adapter' },
      end: none,
      staleChain: true,
      slotError: 'Refused',
    });
    expect(issues.map((i) => [i.kind, i.tone, i.text])).toEqual([
      ['preflight', 'danger', 'Too long'],
      ['preflight', 'warning', 'No style'],
      ['frame', 'danger', 'Refused'],
      ['frame', 'danger', 'Start frame failed: No adapter'],
      ['stale', 'warning', 'The previous shot changed'],
      ['check', 'warning', 'Medium · context conflict (prompt): Repeats the action'],
      ['check', 'danger', 'High · content risk: Risky'],
    ]);
  });

  it('has nothing to show for a clean shot', () => {
    expect(collectShotIssues({ preflight: [], check: null, start: none, end: none, staleChain: false, slotError: null })).toEqual([]);
  });

  it('summarises the count and the worst tone', () => {
    const w: ShotIssue = { id: 'a', kind: 'preflight', tone: 'warning', text: 'x' };
    expect(issueSummary([])).toBeNull();
    expect(issueSummary([w])).toEqual({ count: 1, tone: 'warning', label: '1 issue, show details' });
    expect(issueSummary([w, { ...w, id: 'b', tone: 'danger' }])).toEqual({ count: 2, tone: 'danger', label: '2 issues, show details' });
  });

  it('the poster glyph names the count and what it does', () => {
    const html = renderToStaticMarkup(<IssuesChip summary={{ count: 3, tone: 'danger', label: '3 issues, show details' }} onOpen={() => undefined} />);
    expect(html).toContain('data-testid="issues-chip"');
    expect(html).toContain('aria-label="3 issues, show details"');
    expect(html).not.toContain('>3<'); // DL-131: glyph only
  });

  it('the list shows each issue in full, with Regenerate and Dismiss on the stale chain', () => {
    const long = 'A long note that the card used to clamp to two lines. '.repeat(4).trim();
    const html = renderToStaticMarkup(
      <IssuesList
        issues={[
          { id: 'a', kind: 'check', tone: 'warning', text: long },
          { id: 'b', kind: 'stale', tone: 'warning', text: 'The previous shot changed' },
        ]}
        busy={false}
        onRegenerate={() => undefined}
        onDismiss={() => undefined}
      />,
    );
    expect(html).toContain(long);
    expect(html).toContain('Regenerate');
    expect(html).toContain('Dismiss');
    expect(renderToStaticMarkup(<IssuesList issues={[]} busy={false} onRegenerate={() => undefined} onDismiss={() => undefined} />)).toBe('');
  });

  it('keeps the Check result per shot for the card and the inspector', async () => {
    const result = { ok: true, issues: [] };
    const command = vi.fn().mockResolvedValue({ runId: 'r1' });
    const query = vi.fn().mockResolvedValue(result);
    const done = runShotCheck({ command, query }, 'shot-x', 'p1');
    expect(getShotSession('shot-x').checkBusy).toBe(true);
    await done;
    expect(command).toHaveBeenCalledWith('shot.check', { shotId: 'shot-x' }, 'project:p1');
    expect(getShotSession('shot-x')).toMatchObject({ checkBusy: false, checkResult: result, checkError: null });
    setSlotError('shot-x', 'Refused');
    expect(getShotSession('shot-x').slotError).toBe('Refused');
    expect(getShotSession('other').checkResult).toBeNull();
  });

  it('a Check that returns nothing readable says so', async () => {
    await runShotCheck({ command: vi.fn().mockResolvedValue({ runId: 'r' }), query: vi.fn().mockResolvedValue({ bad: 1 }) }, 'shot-y', 'p1');
    expect(getShotSession('shot-y').checkError).toBe('The check returned nothing readable');
  });
});
