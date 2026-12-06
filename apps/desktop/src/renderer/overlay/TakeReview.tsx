// V9-T09 (A-V9-T09-1): the Review section of the take overlay's side panel. Review (Claude, `take.review`) and Check media (free,
// `take.runQc`) run only on a press; the section shows the five scores, issues, media findings, contact sheet and strips, and the
// suggested next fix from `take.ladder`. The logic is plain functions over a bridge so a stubbed bridge tests it without a DOM.
import { useCallback, useEffect, useState } from 'react';
import { RUBRIC_AXES, type Issue, type LadderAction, type LadderRung, type QcFinding, type ReviewImage, type ReviewRecord, type RubricAxis } from '@kine/schema';
import type { CatalogModelsResult } from '@kine/schema';
import { usableVideoModels } from '../cards/ShotModel';
import { getKine } from '../kine';
import { ReopenSceneDialog } from '../scenes/design/ReopenSceneDialog';
import { REOPEN_PLAN_TEXT } from '../scenes/PlanTab';
import { kineStore, select, useKine } from '../store';
import { Badge, SectionHeader } from '../ui';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Select, SelectItem } from '../ui/kit';
import { estimateLabel } from './ReportIssue';
import styles from './TakeReview.module.css';

const ROLE = 'alertdialog' as const;

type Bridge = ReturnType<typeof getKine>;
type Stream = `project:${string}`;
type Estimate = { credits: number; usd?: number | undefined };

export const mediaUrlOf = (projectId: string, assetId: string): string => `app-media://p/${projectId}/${assetId}?v=original`;
export const axisLabel = (a: RubricAxis): string => a.charAt(0).toUpperCase() + a.slice(1);

export interface ReviewData {
  review: NonNullable<ReviewRecord['review']> | null;
  qc: ReviewRecord['qc'];
  issues: Issue[];
  recommended: LadderRung | null;
  action: LadderAction | null;
}

/** The two queries a mount sends (`take.detail`, `take.ladder`), plus `take.issues` only once a review exists. */
export async function loadReview(kine: Bridge, stream: Stream, takeId: string): Promise<ReviewData> {
  const [detail, ladder] = await Promise.all([kine.query('take.detail', { takeId }, stream), kine.query('take.ladder', { takeId }, stream)]);
  const review = detail.review?.review ?? null;
  const issues = review !== null && review.issueIds.length > 0 ? (await kine.query('take.issues', { takeId }, stream)).issues.filter((i) => review.issueIds.includes(i.id)) : [];
  const recommended = ladder.recommended;
  const action = recommended === null ? null : (ladder.rungs.find((r) => r.rung === recommended)?.action ?? null);
  return { review, qc: detail.review?.qc ?? null, issues, recommended, action };
}

/** Review press: one `take.review {takeId}`. */
export const runReview = (kine: Bridge, stream: Stream, takeId: string) => kine.command('take.review', { takeId }, stream);
/** Check media press: one `take.runQc {takeId}`. */
export const runQc = (kine: Bridge, stream: Stream, takeId: string) => kine.command('take.runQc', { takeId }, stream);

export const FIX_LABEL: Record<string, string> = {
  'take.revise': 'Regenerate with the fixes',
  edit_prompt: 'Edit the prompt',
  open_look: 'Open the look',
  'shot.update': 'Change the model',
  'scene.reopenPlan': 'Reopen the plan',
  'scene.reopen': 'Reopen the scene',
};
export const fixKey = (a: LadderAction): string => (a.kind === 'command' ? a.type : a.kind);

/** What pressing the next-fix button does first: only `take.revise` asks for its quote, nothing is sent that changes data. */
export type FixStep =
  | { kind: 'quote'; estimate: Estimate | null }
  | { kind: 'model'; models: { id: string; name: string }[] }
  | { kind: 'reopen'; plan: boolean; sceneId: string }
  | { kind: 'done' };

export async function startFix(kine: Bridge, stream: Stream, takeId: string, action: LadderAction, deps: { openShot(cardId: string): void; openLook(lookIds: string[]): void }): Promise<FixStep> {
  if (action.kind === 'edit_prompt') {
    deps.openShot(action.cardId);
    return { kind: 'done' };
  }
  if (action.kind === 'open_look') {
    deps.openLook(action.lookIds);
    return { kind: 'done' };
  }
  if (action.type === 'take.revise') return { kind: 'quote', estimate: await kine.query('take.reviseEstimate', { fromTakeId: takeId }, stream).catch(() => null) };
  if (action.type === 'shot.update') {
    const catalog: CatalogModelsResult = await kine.query('catalog.models', {}, 'app');
    return { kind: 'model', models: usableVideoModels(catalog) };
  }
  return { kind: 'reopen', plan: action.type === 'scene.reopenPlan', sceneId: action.payload.sceneId };
}

/** The confirm of a started fix: the only place the fix command goes out. */
export function confirmFix(kine: Bridge, stream: Stream, takeId: string, action: LadderAction, modelId: string | null) {
  if (action.kind === 'command' && action.type === 'take.revise') return kine.command('take.revise', { fromTakeId: takeId, issueIds: action.payload.issueIds, withLessons: true }, stream);
  if (action.kind === 'command' && action.type === 'shot.update' && modelId !== null) return kine.command('shot.update', { shotId: action.payload.shotId, modelId }, stream);
  if (action.kind === 'command' && (action.type === 'scene.reopen' || action.type === 'scene.reopenPlan')) return kine.command(action.type, { sceneId: action.payload.sceneId }, stream);
  return Promise.resolve(undefined);
}

export interface TakeReviewViewProps {
  projectId: string;
  data: ReviewData | null;
  busy: 'review' | 'qc' | null;
  error: string | null;
  onReview(): void;
  onCheckMedia(): void;
  onFix(): void;
  fixBusy?: boolean;
  step?: FixStep | null;
  pickedModel?: string | null;
  onPickModel?(id: string): void;
  onConfirm?(): void;
  onCancel?(): void;
}

function Images({ projectId, sheet, strips }: { projectId: string; sheet: ReviewImage | null; strips: ReviewImage[] }) {
  return (
    <>
      {sheet !== null ? <img className={styles['sheet']} src={mediaUrlOf(projectId, sheet.assetId)} alt="Contact sheet of the take" /> : null}
      {strips.length > 0 ? (
        <div className={styles['strips']}>
          {strips.map((s, i) => (
            <img key={s.assetId} className={styles['sheet']} src={mediaUrlOf(projectId, s.assetId)} alt={`Strip ${i + 1} of the take`} />
          ))}
        </div>
      ) : null}
    </>
  );
}

export function TakeReviewView(p: TakeReviewViewProps) {
  const d = p.data;
  const findings: QcFinding[] = d?.qc?.findings ?? [];
  return (
    <section className={styles['panel']} aria-label="Review" data-testid="take-review">
      <SectionHeader>Review</SectionHeader>
      <div className={styles['row']}>
        <Button variant="secondary" size="sm" isDisabled={p.busy !== null} aria-busy={p.busy === 'review'} onPress={p.onReview}>
          {p.busy === 'review' ? 'Reviewing…' : 'Review'}
        </Button>
        <Button variant="secondary" size="sm" isDisabled={p.busy !== null} aria-busy={p.busy === 'qc'} onPress={p.onCheckMedia}>
          {p.busy === 'qc' ? 'Checking…' : 'Check media'}
        </Button>
      </div>
      {p.error !== null ? (
        <span className={`${styles['error']} caption caption`} role="alert">
          {p.error}
        </span>
      ) : null}
      {d?.review != null ? (
        <>
          <ul className={styles['list']} data-testid="review-scores">
            {RUBRIC_AXES.map((a) => (
              <li key={a} className={styles['score']}>
                <span>{`${axisLabel(a)} ${d.review?.scores[a]}/5`}</span>
              </li>
            ))}
          </ul>
          {d.review.pass ? <Badge tone="success">Passes</Badge> : <Badge tone="warning">Below the line</Badge>}
          <span>{d.review.summary}</span>
          {d.issues.length > 0 ? (
            <ul className={styles['list']} data-testid="review-issues">
              {d.issues.map((i) => (
                <li key={i.id} className={styles['item']}>
                  <span className={styles['score']}>
                    <span className="k-mini">{i.category ?? 'issue'}</span>
                    {i.severity !== null ? <Badge tone={i.severity === 'high' ? 'danger' : 'warning'}>{i.severity}</Badge> : null}
                  </span>
                  <span>{i.description}</span>
                  {i.fixInstruction !== null ? <span className={`${styles['note']} caption caption`}>{i.fixInstruction}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      {d?.qc != null ? (
        <>
          <SectionHeader>Media checks</SectionHeader>
          {findings.length === 0 ? (
            <span className={`${styles['note']} caption caption`}>No problems found</span>
          ) : (
            <ul className={styles['list']} data-testid="qc-findings">
              {findings.map((f, i) => (
                <li key={`${f.check}-${i}`} className={styles['score']}>
                  <span>{f.message}</span>
                  <Badge tone={f.severity === 'error' ? 'danger' : 'warning'}>{f.severity}</Badge>
                </li>
              ))}
            </ul>
          )}
          <Images projectId={p.projectId} sheet={d.qc.contactSheet} strips={d.qc.strips} />
        </>
      ) : null}
      {d?.action != null ? (
        <div className={styles['row']} data-testid="next-fix">
          <span className={`${styles['note']} caption caption`}>Next fix</span>
          {p.step == null ? (
            <Button variant="primary" size="sm" isDisabled={p.fixBusy === true} onPress={p.onFix}>
              {FIX_LABEL[fixKey(d.action)]}
            </Button>
          ) : null}
        </div>
      ) : null}
      {p.step?.kind === 'quote' ? (
        <div className={styles['row']} data-testid="fix-quote">
          <span className={`${styles['note']} caption caption`}>{p.step.estimate !== null ? estimateLabel(p.step.estimate) : 'Cost not known'}</span>
          <Button variant="quiet" size="sm" onPress={p.onCancel}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" isDisabled={p.fixBusy === true} onPress={p.onConfirm}>
            Regenerate
          </Button>
        </div>
      ) : null}
      {p.step?.kind === 'model' ? (
        <div className={styles['row']} data-testid="fix-model">
          <Select
            aria-label="Model"
            placeholder="Choose a model"
            items={p.step.models}
            selectedKey={p.pickedModel === '' ? null : (p.pickedModel ?? null)}
            onSelectionChange={(k) => p.onPickModel?.(String(k))}
          >
            {(m) => <SelectItem id={m.id}>{m.name}</SelectItem>}
          </Select>
          <Button variant="quiet" size="sm" onPress={p.onCancel}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" isDisabled={p.fixBusy === true || (p.pickedModel ?? '') === ''} onPress={p.onConfirm}>
            Change model
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export interface TakeReviewProps {
  projectId: string;
  takeId: string;
  /** Closes the overlay so the inspector or element panel behind it shows. */
  onClose(): void;
}

export default function TakeReview({ projectId, takeId, onClose }: TakeReviewProps) {
  const stream: Stream = `project:${projectId}`;
  const [data, setData] = useState<ReviewData | null>(null);
  const [busy, setBusy] = useState<'review' | 'qc' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<FixStep | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [fixBusy, setFixBusy] = useState(false);
  const row = useKine((s) => s.entities['takes']?.[takeId]);
  const fail = (err: unknown): void => setError(err instanceof Error ? err.message : String(err));

  const refetch = useCallback((): void => {
    loadReview(getKine(), stream, takeId).then(setData, fail);
  }, [stream, takeId]);
  // Mount and every `take.upserted` for this take (the store row changes): only the two queries, no command.
  useEffect(refetch, [refetch, row]);

  const run = (which: 'review' | 'qc'): void => {
    setBusy(which);
    setError(null);
    (which === 'review' ? runReview : runQc)(getKine(), stream, takeId)
      .then(refetch, fail)
      .finally(() => setBusy(null));
  };
  const action = data?.action ?? null;
  const press = (): void => {
    if (action === null) return;
    setError(null);
    const deps = {
      openShot: (cardId: string): void => {
        select({ kind: 'card', id: cardId });
        onClose();
      },
      openLook: (lookIds: string[]): void => {
        const subject = (kineStore.getState().entities['looks']?.[lookIds[0] ?? ''] as { subject_id?: string } | undefined)?.subject_id;
        if (subject !== undefined) select({ kind: 'element', id: subject });
        onClose();
      },
    };
    startFix(getKine(), stream, takeId, action, deps).then(setStep, fail);
  };
  const confirm = (): void => {
    if (action === null) return;
    setFixBusy(true);
    confirmFix(getKine(), stream, takeId, action, picked)
      .then(() => {
        setStep(null);
        refetch();
      }, fail)
      .finally(() => setFixBusy(false));
  };
  const cancel = (): void => setStep(null);

  return (
    <>
      <TakeReviewView
        projectId={projectId}
        data={data}
        busy={busy}
        error={error}
        onReview={() => run('review')}
        onCheckMedia={() => run('qc')}
        onFix={press}
        fixBusy={fixBusy}
        step={step}
        pickedModel={picked}
        onPickModel={setPicked}
        onConfirm={confirm}
        onCancel={cancel}
      />
      {step?.kind === 'reopen' ? (
        step.plan ? (
          <Modal isOpen onOpenChange={(o) => { if (!o) cancel(); }} className={`react-aria-Modal ${styles['confirm'] ?? ''}`}>
            <Dialog role={ROLE}>
              <Heading slot="title">Reopen plan?</Heading>
              <DialogBody>{REOPEN_PLAN_TEXT}</DialogBody>
              <DialogFooter>
                <Button variant="secondary" autoFocus onPress={cancel}>
                  Cancel
                </Button>
                <Button variant="primary" onPress={confirm}>
                  Reopen plan
                </Button>
              </DialogFooter>
            </Dialog>
          </Modal>
        ) : (
          <ReopenSceneDialog heading="the scene" onCancel={cancel} onConfirm={confirm} />
        )
      ) : null}
    </>
  );
}
