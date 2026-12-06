// DL-124: a shot's issues (rule pre-flight, the Claude Check, failed start/end frames, the stale chain). The card shows only
// their count in the poster (IssuesChip); the inspector lists them in full (IssuesList). The Check result and the last refused
// frame command are kept per shot for the session, so the card and the inspector read the same state.
import { useSyncExternalStore } from 'react';
import { PreflightCheckOutputSchema, type PreflightCheckOutput, type PreflightIssueDto } from '@kine/schema';
import { Icon } from '../shell/icons';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Text } from '../ui/kit';
import type { FrameSlot } from './GenerationCard';
import styles from './GenerationCard.module.css';

export type IssueTone = 'danger' | 'warning';

export interface ShotIssue {
  id: string;
  kind: 'preflight' | 'check' | 'frame' | 'stale';
  tone: IssueTone;
  text: string;
  /** DL-131 (3): a lint or Check issue Claude can fix; stale-chain and frame issues are not. */
  fixable: boolean;
  /** The `shot.fixIssues` payload entry of a fixable issue. */
  fix?: ClaudeIssue;
}

/** One entry of the `shot.fixIssues` payload (DL-131 (2)). */
export interface ClaudeIssue {
  source: 'lint' | 'check';
  code?: string;
  message: string;
  field?: string;
}

export interface ShotIssueInput {
  preflight: readonly PreflightIssueDto[];
  check: PreflightCheckOutput | null;
  start: FrameSlot;
  end: FrameSlot;
  staleChain: boolean;
  slotError: string | null;
  /** Check issues Claude fixed this session (their notes); they leave the list until the next Check. */
  fixedChecks?: readonly string[];
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export const STALE_TEXT = 'The previous shot changed';

/** Every issue of the shot, in a fixed order: pre-flight, frames, stale chain, Check. */
export function collectShotIssues(i: ShotIssueInput): ShotIssue[] {
  const out: ShotIssue[] = [];
  i.preflight.forEach((p, n) => out.push({ id: `pf:${n}:${p.ruleId}`, kind: 'preflight', tone: p.severity === 'block' ? 'danger' : 'warning', text: p.message, ...(p.ruleId.startsWith('lint.') ? { fixable: true, fix: { source: 'lint' as const, code: p.ruleId.slice(5), message: p.message } } : { fixable: false }) }));
  if (i.slotError !== null && i.slotError !== '') out.push({ id: 'frame:cmd', kind: 'frame', tone: 'danger', text: i.slotError, fixable: false });
  const frame = (label: string, f: FrameSlot): void => {
    if (f.state === 'failed' && f.error !== undefined && f.error !== '') out.push({ id: `frame:${label}`, kind: 'frame', tone: 'danger', text: `${label} failed: ${f.error}`, fixable: false });
  };
  frame('Start frame', i.start);
  frame('End frame', i.end);
  if (i.staleChain) out.push({ id: 'stale', kind: 'stale', tone: 'warning', text: STALE_TEXT, fixable: false });
  i.check?.issues.forEach((c, n) => {
    if (i.fixedChecks?.includes(c.note)) return;
    out.push({
      id: `check:${n}`,
      kind: 'check',
      tone: c.severity === 'high' ? 'danger' : 'warning',
      text: `${capital(c.severity)} · ${c.type.replace('_', ' ')}${c.field !== undefined ? ` (${c.field})` : ''}: ${c.note}`,
      fixable: true,
      fix: { source: 'check', code: c.type, message: c.note, ...(c.field !== undefined ? { field: c.field } : {}) },
    });
  });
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
    <Button
      variant="quiet"
      size="sm"
      className={`${styles['issues']} ${summary.tone === 'danger' ? styles['issuesDanger'] : styles['issuesWarning']}`}
      aria-label={summary.label}
      data-testid="issues-chip"
      onPress={onOpen}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Icon name="alert" size={10} />
    </Button>
  );
}

export interface IssuesListProps {
  issues: readonly ShotIssue[];
  busy: boolean;
  onRegenerate(): void;
  onDismiss(): void;
  /** DL-131 (3): Fix on one issue; absent = no Fix buttons. */
  onFix?(issue: ShotIssue): void;
  onFixAll?(): void;
  /** A Fix is running: every Fix button is disabled. */
  fixBusy?: boolean;
  /** The LLM backend is unavailable: the Fix buttons are disabled and the note says why. */
  unavailable?: boolean;
}

/** The inspector's list: every issue in full; lint and Check issues carry Fix, the stale chain Regenerate and Dismiss. */
export function IssuesList({ issues, busy, onRegenerate, onDismiss, onFix, onFixAll, fixBusy = false, unavailable = false }: IssuesListProps) {
  if (issues.length === 0) return null;
  const fixOff = busy || fixBusy || unavailable;
  const canFix = onFix !== undefined && issues.some((i) => i.fixable);
  return (
    <>
      <ul className={styles['issueList']} data-testid="issue-list">
        {issues.map((i) => (
          <li key={i.id} className={`caption ${i.tone === 'danger' ? styles['error'] : styles['warn']}`} data-testid={`issue-${i.kind}`}>
            {i.text}
            {i.kind === 'stale' ? (
              <span className={styles['actions']}>
                <Button variant="secondary" size="sm" isDisabled={busy} onPress={onRegenerate}>
                  Regenerate
                </Button>
                <Button variant="quiet" size="sm" isDisabled={busy} onPress={onDismiss}>
                  Dismiss
                </Button>
              </span>
            ) : null}
            {i.fixable && onFix !== undefined ? (
              <span className={styles['actions']}>
                <Button variant="secondary" size="sm" isDisabled={fixOff} onPress={() => onFix(i)}>
                  Fix
                </Button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {canFix && onFixAll !== undefined ? (
        <div className={styles['actions']}>
          <Button variant="secondary" size="sm" isDisabled={fixOff} onPress={onFixAll}>
            {fixBusy ? 'Fixing…' : 'Fix all with Claude'}
          </Button>
        </div>
      ) : null}
      {canFix && unavailable ? <div className="caption">Claude unavailable</div> : null}
    </>
  );
}

export interface ShotSession {
  checkBusy: boolean;
  checkResult: PreflightCheckOutput | null;
  checkError: string | null;
  /** Why the last start/end frame command was refused. */
  slotError: string | null;
  /** Check issues (their notes) Claude fixed since the last Check (DL-131 (3)). */
  fixedChecks: readonly string[];
  /** "Press Check to confirm" shows after a fix, until the next Check. */
  fixNote: boolean;
}

const EMPTY: ShotSession = { checkBusy: false, checkResult: null, checkError: null, slotError: null, fixedChecks: [], fixNote: false };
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

/** A fix succeeded: the fixed Check issues leave the list and the confirm note shows (DL-131 (3)). */
export const markFixed = (shotId: string, fixed: readonly ClaudeIssue[]): void =>
  patch(shotId, { fixedChecks: [...getShotSession(shotId).fixedChecks, ...fixed.filter((f) => f.source === 'check').map((f) => f.message)], fixNote: true });

/** Undo of a fix: the Check issues return. */
export const unmarkFixed = (shotId: string, fixed: readonly ClaudeIssue[]): void =>
  patch(shotId, { fixedChecks: getShotSession(shotId).fixedChecks.filter((m) => !fixed.some((f) => f.source === 'check' && f.message === m)) });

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
  patch(shotId, { checkBusy: true, checkError: null, fixNote: false });
  try {
    const res = (await kine.command('shot.check', { shotId }, stream)) as { runId: string };
    const parsed = PreflightCheckOutputSchema.safeParse(await kine.query('llm.runResult', { runId: res.runId }, stream));
    if (!parsed.success) throw new Error('The check returned nothing readable');
    patch(shotId, { checkBusy: false, checkResult: parsed.data, fixedChecks: [] });
  } catch (err) {
    patch(shotId, { checkBusy: false, checkError: err instanceof Error ? err.message : String(err) });
  }
}

/** DL-131 (4): Replace sends `shot.update {shotId, prompt}`; a refusal (`multi_cut:` ...) comes back as the dialog's caption. */
export async function replaceOverride(send: (shotId: string, prompt: string) => Promise<unknown>, shotId: string, proposal: string): Promise<{ error: string } | { ok: true }> {
  try {
    await send(shotId, proposal);
    return { ok: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

const ALERT = 'alertdialog' as const;

export interface OverrideConfirmProps {
  proposal: string;
  busy: boolean;
  error: string | null;
  onCancel(): void;
  onReplace(): void;
}

/** DL-131 (4): the kit Modal + alertdialog (the reopen-scene pattern); Cancel is focused first and Escape cancels. */
export function OverrideConfirm({ proposal, busy, error, onCancel, onReplace }: OverrideConfirmProps) {
  return (
    <Modal isOpen onOpenChange={(o) => { if (!o) onCancel(); }} className={`react-aria-Modal ${styles['confirm'] ?? ''}`}>
      <Dialog role={ALERT} className="react-aria-Dialog k-dialog">
        <Heading slot="title">Replace your custom prompt?</Heading>
        <DialogBody>
          <Text>Claude proposes this prompt in place of the one you wrote. Replace is one undoable change.</Text>
          <Text data-testid="override-proposal" className={styles['proposal']}>{proposal}</Text>
          {error === null ? null : (
            <div className="caption" role="alert">
              {error}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" autoFocus onPress={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" isDisabled={busy} onPress={onReplace}>
            Replace
          </Button>
        </DialogFooter>
      </Dialog>
    </Modal>
  );
}
