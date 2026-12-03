// DL-99 (1)–(4) UI: report an issue on a take, let Claude turn the note into issues, tick the ones to fix and regenerate.
// Report issue → `take.reportIssue`, Analyse → `take.analyzeIssue`, `take.issues` for the found rows, `take.reviseEstimate` for the
// cost, Regenerate → `take.revise` with the ticked ids. The pin is optional: a click on an image or the current video time.
import { useEffect, useState, type ReactNode } from 'react';
import type { Issue, Pin } from '@kine/schema';
import { studioStream } from '../home/studio/useStudio';
import { getKine } from '../kine';
import { SuggestedLessons, type LessonItem } from '../lessons/SuggestedLessons';
import { Button, Input, Progress, SectionHeader, TextArea } from '../ui';
import styles from './ReportIssue.module.css';

/** The pin a click on an image makes: the position inside the image, 0..1. */
export function pinFromClick(rect: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number): Pin {
  const clamp = (v: number): number => Math.min(1, Math.max(0, v));
  return { x: clamp((clientX - rect.left) / (rect.width || 1)), y: clamp((clientY - rect.top) / (rect.height || 1)) };
}

/** The pin the current video time makes. */
export const pinFromTime = (seconds: number): Pin => ({ frameMs: Math.max(0, Math.round(seconds * 1000)) });

export const pinLabel = (pin: Pin): string =>
  pin.frameMs !== undefined ? `Pinned at ${(pin.frameMs / 1000).toFixed(1)} s` : `Pinned at ${Math.round((pin.x ?? 0) * 100)} %, ${Math.round((pin.y ?? 0) * 100)} %`;

export const tickedIds = (issues: readonly { id: string }[], off: ReadonlySet<string>): string[] => issues.filter((i) => !off.has(i.id)).map((i) => i.id);

/** The ticked issues whose text the user changed (DL-99 (3)); sent with `take.revise` so core stores and uses them. */
export const issueEditsFor = (issues: readonly Issue[], off: ReadonlySet<string>, descriptions: Readonly<Record<string, string>>): { issueId: string; note: string }[] =>
  issues.flatMap((i) => {
    const text = descriptions[i.id]?.trim();
    return off.has(i.id) || text === undefined || text === '' || text === (i.description ?? '') ? [] : [{ issueId: i.id, note: text.slice(0, 500) }];
  });

export const estimateLabel = (e: { credits: number; usd?: number | undefined }): string => `About ${e.credits} credits${e.usd !== undefined ? ` (≈ $${e.usd.toFixed(2)})` : ''}`;

export type ReportStep = 'write' | 'analysing' | 'review';

export interface ReportIssueViewProps {
  step: ReportStep;
  note: string;
  onNote(v: string): void;
  pin: Pin | null;
  onClearPin(): void;
  /** A video can pin its current time; an image pins by a click on it, so it shows a hint instead. */
  canPinTime: boolean;
  onPinTime(): void;
  issues: Issue[];
  descriptions: Record<string, string>;
  onDescription(id: string, v: string): void;
  off: ReadonlySet<string>;
  onToggle(id: string): void;
  estimate: { credits: number; usd?: number | undefined } | null;
  withoutLessons: boolean;
  onWithoutLessons(v: boolean): void;
  /** S21-T07: "Remember this for this film" on an issue (`issue.remember`); the proposed lessons then show under the list. */
  onRemember?(issueId: string): void;
  suggested?: ReactNode;
  busy: boolean;
  error: string | null;
  onAnalyse(): void;
  onRegenerate(): void;
  onCancel(): void;
}

export function ReportIssueView(p: ReportIssueViewProps) {
  const ticked = tickedIds(p.issues, p.off);
  const randomCause = p.issues.some((i) => i.likelyCause === 'random');
  return (
    <section className={styles['panel']} aria-label="Report issue" data-testid="report-issue">
      <SectionHeader>Report issue</SectionHeader>
      {p.step === 'review' ? (
        <>
          <ul className={styles['list']} data-testid="issue-list">
            {p.issues.map((i) => (
              <li key={i.id} className={styles['item']}>
                <label className="k-check">
                  <input type="checkbox" checked={!p.off.has(i.id)} onChange={() => p.onToggle(i.id)} aria-label={`Fix: ${i.description ?? i.category ?? 'issue'}`} />
                </label>
                <span className={styles['grow']}>
                  <Input aria-label="Issue description" value={p.descriptions[i.id] ?? i.description ?? ''} onChange={(e) => p.onDescription(i.id, e.target.value)} />
                </span>
                {p.onRemember === undefined || i.lessonId !== null ? null : (
                  <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={() => p.onRemember?.(i.id)}>
                    Remember this for this film
                  </button>
                )}
              </li>
            ))}
          </ul>
          {p.suggested}
          {randomCause ? <span className={styles['note']}>A plain re-roll may be enough: some of these look random.</span> : null}
          {p.estimate !== null ? (
            <span className={styles['note']} data-testid="revise-estimate">
              {estimateLabel(p.estimate)}
            </span>
          ) : null}
          <div className={styles['row']}>
            <button className="k-switch" type="button" role="switch" aria-checked={p.withoutLessons} aria-label="Revise without lessons" onClick={() => p.onWithoutLessons(!p.withoutLessons)} />
            <span>Revise without lessons</span>
          </div>
        </>
      ) : (
        <>
          <TextArea aria-label="What is wrong with this take?" placeholder="What is wrong with this take?" value={p.note} disabled={p.step === 'analysing'} onChange={(e) => p.onNote(e.target.value)} />
          <div className={styles['row']}>
            {p.pin !== null ? (
              <>
                <span className={styles['note']} data-testid="pin-label">
                  {pinLabel(p.pin)}
                </span>
                <Button variant="ghost" onClick={p.onClearPin}>
                  Clear pin
                </Button>
              </>
            ) : p.canPinTime ? (
              <Button variant="ghost" onClick={p.onPinTime}>
                Pin this moment
              </Button>
            ) : (
              <span className={styles['note']}>Click the image to pin a spot (optional).</span>
            )}
          </div>
          {p.step === 'analysing' ? (
            <>
              <Progress indeterminate label="Analysing" />
              <span className={styles['note']}>Claude is looking at it…</span>
            </>
          ) : null}
        </>
      )}
      {p.error !== null ? (
        <span className="caption" role="alert">
          {p.error}
        </span>
      ) : null}
      <div className={styles['row']}>
        <Button variant="ghost" onClick={p.onCancel}>
          Cancel
        </Button>
        {p.step === 'review' ? (
          <Button variant="primary" disabled={p.busy || ticked.length === 0} onClick={p.onRegenerate}>
            Regenerate
          </Button>
        ) : (
          <Button variant="primary" disabled={p.busy || p.step === 'analysing' || p.note.trim() === ''} onClick={p.onAnalyse}>
            Analyse
          </Button>
        )}
      </div>
    </section>
  );
}

export interface ReportIssueProps {
  /** Omitted for a studio take: its commands run on the Studio library stream (`studio.library`, spec 16 §8). */
  projectId?: string;
  takeId: string;
  pin: Pin | null;
  onClearPin(): void;
  canPinTime: boolean;
  onPinTime(): void;
  onClose(): void;
}

export default function ReportIssue({ projectId, takeId, pin, onClearPin, canPinTime, onPinTime, onClose }: ReportIssueProps) {
  const [libraryStream, setLibraryStream] = useState<`project:${string}` | undefined>(undefined);
  useEffect(() => {
    if (projectId === undefined) void studioStream().then(setLibraryStream, () => undefined);
  }, [projectId]);
  const stream = projectId === undefined ? libraryStream : (`project:${projectId}` as const);
  const [step, setStep] = useState<ReportStep>('write');
  const [note, setNote] = useState('');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [descriptions, setDescriptions] = useState<Record<string, string>>({});
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [estimate, setEstimate] = useState<{ credits: number; usd?: number | undefined } | null>(null);
  const [withoutLessons, setWithoutLessons] = useState(false);
  const [proposed, setProposed] = useState<LessonItem[]>([]);
  const refetchProposed = (): void => {
    getKine()
      .query('lessons.list', { status: 'proposed' }, stream)
      .then((r) => setProposed(r.lessons), () => undefined);
  };
  const remember = (issueId: string): void => {
    setError(null);
    getKine().command('issue.remember', { issueId }, stream).then(refetchProposed, fail);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fail = (err: unknown): void => setError(err instanceof Error ? err.message : String(err));

  useEffect(() => {
    if (step !== 'review') return;
    let active = true;
    getKine()
      .query('take.reviseEstimate', { fromTakeId: takeId }, stream)
      .then((e) => active && setEstimate(e))
      .catch(() => active && setEstimate(null));
    return () => void (active = false);
  }, [step, takeId, stream]);

  const analyse = (): void => {
    setError(null);
    setStep('analysing');
    const kine = getKine();
    void (async () => {
      try {
        const { issueId } = await kine.command('take.reportIssue', { takeId, note: note.trim(), ...(pin !== null ? { pin } : {}) }, stream);
        const found = await kine.command('take.analyzeIssue', { issueId }, stream);
        const all = (await kine.query('take.issues', { takeId }, stream)).issues;
        const own = all.filter((i) => found.issueIds.includes(i.id));
        setIssues(own.length > 0 ? own : all.filter((i) => i.id === issueId));
        setStep('review');
        refetchProposed();
      } catch (err) {
        fail(err);
        setStep('write');
      }
    })();
  };

  const regenerate = (): void => {
    setBusy(true);
    setError(null);
    const issueEdits = issueEditsFor(issues, off, descriptions);
    getKine()
      .command('take.revise', { fromTakeId: takeId, issueIds: tickedIds(issues, off), withLessons: !withoutLessons, ...(issueEdits.length > 0 ? { issueEdits } : {}) }, stream)
      .then(() => onClose())
      .catch(fail)
      .finally(() => setBusy(false));
  };

  return (
    <ReportIssueView
      step={step}
      note={note}
      onNote={setNote}
      pin={pin}
      onClearPin={onClearPin}
      canPinTime={canPinTime}
      onPinTime={onPinTime}
      issues={issues}
      descriptions={descriptions}
      onDescription={(id, v) => setDescriptions((d) => ({ ...d, [id]: v }))}
      off={off}
      onToggle={(id) =>
        setOff((o) => {
          const n = new Set(o);
          if (n.has(id)) n.delete(id);
          else n.add(id);
          return n;
        })
      }
      estimate={estimate}
      withoutLessons={withoutLessons}
      onWithoutLessons={setWithoutLessons}
      onRemember={remember}
      suggested={<SuggestedLessons lessons={proposed} stream={stream} onChanged={refetchProposed} />}
      busy={busy}
      error={error}
      onAnalyse={analyse}
      onRegenerate={regenerate}
      onCancel={onClose}
    />
  );
}
