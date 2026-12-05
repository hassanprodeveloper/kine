// DL-124: a shot's issues (rule pre-flight, the Claude Check, failed start/end frames, the stale chain). The card shows only
// their count in the poster (IssuesChip); the inspector lists them in full (IssuesList). The Check result and the last refused
// frame command are kept per shot for the session, so the card and the inspector read the same state.
import { useSyncExternalStore } from 'react';
import { PreflightCheckOutputSchema, type PreflightCheckOutput, type PreflightIssueDto } from '@kine/schema';
import { Icon } from '../shell/icons';
import { Button } from '../ui';
import type { FrameSlot } from './GenerationCard';
import styles from './GenerationCard.module.css';

export type IssueTone = 'danger' | 'warning';

export interface ShotIssue {
  id: string;
  kind: 'preflight' | 'check' | 'frame' | 'stale';
  tone: IssueTone;
  text: string;
}

export interface ShotIssueInput {
  preflight: readonly PreflightIssueDto[];
  check: PreflightCheckOutput | null;
  start: FrameSlot;
  end: FrameSlot;
  staleChain: boolean;
  slotError: string | null;
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export const STALE_TEXT = 'The previous shot changed';

/** Every issue of the shot, in a fixed order: pre-flight, frames, stale chain, Check. */
export function collectShotIssues(i: ShotIssueInput): ShotIssue[] {
  const out: ShotIssue[] = [];
  i.preflight.forEach((p, n) => out.push({ id: `pf:${n}:${p.ruleId}`, kind: 'preflight', tone: p.severity === 'block' ? 'danger' : 'warning', text: p.message }));
  if (i.slotError !== null && i.slotError !== '') out.push({ id: 'frame:cmd', kind: 'frame', tone: 'danger', text: i.slotError });
  const frame = (label: string, f: FrameSlot): void => {
    if (f.state === 'failed' && f.error !== undefined && f.error !== '') out.push({ id: `frame:${label}`, kind: 'frame', tone: 'danger', text: `${label} failed: ${f.error}` });
  };
  frame('Start frame', i.start);
  frame('End frame', i.end);
  if (i.staleChain) out.push({ id: 'stale', kind: 'stale', tone: 'warning', text: STALE_TEXT });
  i.check?.issues.forEach((c, n) =>
    out.push({
      id: `check:${n}`,
      kind: 'check',
      tone: c.severity === 'high' ? 'danger' : 'warning',
      text: `${capital(c.severity)} · ${c.type.replace('_', ' ')}${c.field !== undefined ? ` (${c.field})` : ''}: ${c.note}`,
    }),
  );
  return out;
}

export interface IssueSummary {
  count: number;
  tone: IssueTone;
  label: string;
}

/** The poster chip's count, worst tone and accessible name; null when there is nothing to show. */
export function issueSummary(issues: readonly ShotIssue[]): IssueSummary | null {
  if (issues.length === 0) return null;
  const count = issues.length;
  return { count, tone: issues.some((i) => i.tone === 'danger') ? 'danger' : 'warning', label: `${count} ${count === 1 ? 'issue' : 'issues'}, show details` };
}

/** The issues chip in the poster's top-right stack; a click opens the inspector (the caller selects the card). */
export function IssuesChip({ summary, onOpen }: { summary: IssueSummary; onOpen(): void }) {
  return (
    <button
      type="button"
      className={`${styles['issues']} ${summary.tone === 'danger' ? styles['issuesDanger'] : styles['issuesWarning']}`}
      aria-label={summary.label}
      title={summary.label}
      data-testid="issues-chip"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Icon name="alert" size={10} />
      <span>{summary.count}</span>
    </button>
  );
}

/** The inspector's list: every issue in full; the stale chain carries Regenerate and Dismiss. */
export function IssuesList({ issues, busy, onRegenerate, onDismiss }: { issues: readonly ShotIssue[]; busy: boolean; onRegenerate(): void; onDismiss(): void }) {
  if (issues.length === 0) return null;
  return (
    <ul className={styles['issueList']} data-testid="issue-list">
      {issues.map((i) => (
        <li key={i.id} className={`caption ${i.tone === 'danger' ? styles['error'] : styles['warn']}`} data-testid={`issue-${i.kind}`}>
          {i.text}
          {i.kind === 'stale' ? (
            <span className={styles['actions']}>
              <Button className="k-btn--sm" disabled={busy} onClick={onRegenerate}>
                Regenerate
              </Button>
              <Button className="k-btn--sm" variant="ghost" disabled={busy} onClick={onDismiss}>
                Dismiss
              </Button>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export interface ShotSession {
  checkBusy: boolean;
  checkResult: PreflightCheckOutput | null;
  checkError: string | null;
  /** Why the last start/end frame command was refused. */
  slotError: string | null;
}

const EMPTY: ShotSession = { checkBusy: false, checkResult: null, checkError: null, slotError: null };
const sessions = new Map<string, ShotSession>();
const listeners = new Set<() => void>();

export const getShotSession = (shotId: string): ShotSession => sessions.get(shotId) ?? EMPTY;

function patch(shotId: string, next: Partial<ShotSession>): void {
  sessions.set(shotId, { ...getShotSession(shotId), ...next });
  for (const l of listeners) l();
}

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const setSlotError = (shotId: string, error: string | null): void => patch(shotId, { slotError: error });

export function useShotSession(shotId: string): ShotSession {
  const get = (): ShotSession => getShotSession(shotId);
  return useSyncExternalStore(subscribe, get, get);
}

export interface CheckBridge {
  command(name: 'shot.check', payload: { shotId: string }, stream: `project:${string}`): Promise<unknown>;
  query(name: 'llm.runResult', payload: { runId: string }, stream: `project:${string}`): Promise<unknown>;
}

/** V14-T10 (DL-10, DL-50): the Claude pre-flight, run only when pressed; its findings are advice and never block Generate. */
export async function runShotCheck(kine: CheckBridge, shotId: string, projectId: string): Promise<void> {
  const stream = `project:${projectId}` as const;
  patch(shotId, { checkBusy: true, checkError: null });
  try {
    const res = (await kine.command('shot.check', { shotId }, stream)) as { runId: string };
    const parsed = PreflightCheckOutputSchema.safeParse(await kine.query('llm.runResult', { runId: res.runId }, stream));
    if (!parsed.success) throw new Error('The check returned nothing readable');
    patch(shotId, { checkBusy: false, checkResult: parsed.data });
  } catch (err) {
    patch(shotId, { checkBusy: false, checkError: err instanceof Error ? err.message : String(err) });
  }
}
