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

  it('marks lint and Check issues fixable with their Claude payload; blocks, frames and the stale chain are not', () => {
    const issues = collectShotIssues({
      preflight: [
        { ruleId: 'lint.vague_word', severity: 'warn', message: '"cool" is vague; say what is seen.' },
        { ruleId: 'duration', severity: 'block', message: 'Too long' },
      ],
      check: { ok: false, issues: [{ type: 'context_conflict', severity: 'medium', note: 'Repeats the action', field: 'prompt' }] },
      start: { ...none, cardId: 'k', state: 'failed', error: 'No adapter' },
      end: none,
      staleChain: true,
      slotError: null,
    });
    expect(issues.map((i) => [i.kind, i.fixable])).toEqual([['preflight', true], ['preflight', false], ['frame', false], ['stale', false], ['check', true]]);
    expect(issues[0]!.fix).toEqual({ source: 'lint', code: 'vague_word', message: '"cool" is vague; say what is seen.' });
    expect(issues[4]!.fix).toEqual({ source: 'check', code: 'context_conflict', message: 'Repeats the action', field: 'prompt' });
  });

  it('a Check issue Claude fixed leaves the list', () => {
    const check = { ok: false, issues: [{ type: 'context_conflict' as const, severity: 'medium' as const, note: 'Repeats the action' }] };
    const base = { preflight: [], check, start: none, end: none, staleChain: false, slotError: null };
    expect(collectShotIssues({ ...base, fixedChecks: ['Repeats the action'] })).toEqual([]);
  });

  it('the list offers Fix on fixable issues and Fix all, none on the stale chain; Claude unavailable disables them', () => {
    const issues: ShotIssue[] = [
      { id: 'a', kind: 'preflight', tone: 'warning', text: 'x', fixable: true },
      { id: 'b', kind: 'stale', tone: 'warning', text: 'The previous shot changed', fixable: false },
    ];
    const html = renderToStaticMarkup(<IssuesList issues={issues} busy={false} onRegenerate={() => undefined} onDismiss={() => undefined} onFix={() => undefined} onFixAll={() => undefined} />);
    expect(html.match(/>Fix</g)).toHaveLength(1);
    expect(html).toContain('Fix all with Claude');
    const off = renderToStaticMarkup(<IssuesList issues={issues} busy={false} onRegenerate={() => undefined} onDismiss={() => undefined} onFix={() => undefined} onFixAll={() => undefined} unavailable />);
    expect(off).toContain('Claude unavailable');
    expect(off).toContain('disabled');
  });

  it('has nothing to show for a clean shot', () => {
    expect(collectShotIssues({ preflight: [], check: null, start: none, end: none, staleChain: false, slotError: null })).toEqual([]);
  });

  it('summarises the count and the worst tone', () => {
    const w: ShotIssue = { id: 'a', kind: 'preflight', tone: 'warning', text: 'x', fixable: false };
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
          { id: 'a', kind: 'check', tone: 'warning', text: long, fixable: false },
          { id: 'b', kind: 'stale', tone: 'warning', text: 'The previous shot changed', fixable: false },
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

describe('replace a custom prompt (DL-131 (4))', () => {
  it('sends the proposal and reports a refusal as the dialog caption', async () => {
    const { replaceOverride } = await import('./shot-issues');
    const send = vi.fn().mockResolvedValue({});
    expect(await replaceOverride(send, 'sh1', 'New prompt')).toEqual({ ok: true });
    expect(send).toHaveBeenCalledWith('sh1', 'New prompt');
    const refused = vi.fn().mockRejectedValue(new Error('multi_cut: edit the cuts'));
    expect(await replaceOverride(refused, 'sh1', 'New prompt')).toEqual({ error: 'multi_cut: edit the cuts' });
  });
});
