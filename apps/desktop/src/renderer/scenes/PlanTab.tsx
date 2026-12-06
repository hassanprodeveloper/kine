// The Plan tab of the scene panel (V6-T10, A-V6-T10-1): the director's coverage of one scene. Empty: Write with Claude
// (`scene.writePlan`) or Write by hand; with a plan: status, intent, numbered coverage, Edit (`scene.setPlan`), Confirm / Reopen, coverage notes.
import { useEffect, useState } from 'react';
import { CAMERA_MOVES, CAMERA_MOVE_LABELS, CAMERA_STATIC_LABEL, ScenePlanSchema, cameraLockLabel, type CameraLock, type CameraMove, type ScenePlan } from '@kine/schema';
import { getKine } from '../kine';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Radio, RadioGroup, Select, SelectItem, TextField, Text, Tooltip, TooltipTrigger } from '../ui/kit';
import css from './PlanTab.module.css';

const ALERT_DIALOG = 'alertdialog' as const;

export interface PlanRow {
  purpose: string;
  framing: string;
  camera: CameraLock;
  reason: string;
}
export interface PlanDraft {
  intent: string;
  rows: PlanRow[];
  signature: number | null;
  signatureReason: string;
  moveVariety: string;
}

export const emptyPlanRow = (): PlanRow => ({ purpose: '', framing: '', camera: { kind: 'static' }, reason: '' });
export const emptyPlanDraft = (): PlanDraft => ({ intent: '', rows: [emptyPlanRow()], signature: null, signatureReason: '', moveVariety: '' });
export const draftFromPlan = (p: ScenePlan): PlanDraft => ({
  intent: p.intent,
  rows: p.coverage.map((c) => ({ ...c })),
  signature: p.signatureShot?.index ?? null,
  signatureReason: p.signatureShot?.reason ?? '',
  moveVariety: p.moveVariety,
});

/** The draft as a plan; an error line (no command sent) when the schema refuses it. */
export function planFromDraft(d: PlanDraft): { plan: ScenePlan } | { error: string } {
  const r = ScenePlanSchema.safeParse({
    intent: d.intent,
    coverage: d.rows,
    signatureShot: d.signature === null ? null : { index: d.signature, reason: d.signatureReason.trim() === '' ? 'Signature shot' : d.signatureReason },
    moveVariety: d.moveVariety,
  });
  return r.success ? { plan: r.data } : { error: 'Fill in the intent and, for every shot, purpose, framing and reason.' };
}

/** Move a row up (-1) or down (1); the signature index follows its row. */
export function moveRow(d: PlanDraft, i: number, by: -1 | 1): PlanDraft {
  const j = i + by;
  if (j < 0 || j >= d.rows.length) return d;
  const rows = [...d.rows];
  [rows[i], rows[j]] = [rows[j]!, rows[i]!];
  const signature = d.signature === i ? j : d.signature === j ? i : d.signature;
  return { ...d, rows, signature };
}

/** Remove a row; the signature follows or clears. */
export function removeRow(d: PlanDraft, i: number): PlanDraft {
  const signature = d.signature === null || d.signature === i ? null : d.signature > i ? d.signature - 1 : d.signature;
  return { ...d, rows: d.rows.filter((_, j) => j !== i), signature };
}

const lockValue = (c: CameraLock): string => (c.kind === 'static' ? 'static' : c.move);
const lockFromValue = (v: string): CameraLock => (v === 'static' ? { kind: 'static' } : { kind: 'move', move: v as CameraMove });

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : typeof e === 'object' && e !== null && 'message' in e ? String((e as { message: unknown }).message) : String(e));

export type PlanSend = (type: 'scene.writePlan' | 'scene.setPlan' | 'scene.confirmPlan' | 'scene.reopenPlan', payload: Record<string, unknown>) => Promise<unknown>;

/** One command, then `done` (refetch); an engine refusal comes back as its message. */
export async function planCommand(type: Parameters<PlanSend>[0], payload: Record<string, unknown>, send: PlanSend, done: () => void): Promise<{ ok: true } | { error: string }> {
  try {
    await send(type, payload);
    done();
    return { ok: true };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

/** Save: sends `scene.setPlan` only with a schema-valid plan. */
export async function savePlanFlow(sceneId: string, draft: PlanDraft, send: PlanSend, done: () => void): Promise<{ ok: true } | { error: string }> {
  const v = planFromDraft(draft);
  if ('error' in v) return v;
  return planCommand('scene.setPlan', { sceneId, plan: v.plan }, send, done);
}

export const PLAN_STATUS: Record<string, string> = { awaiting_confirmation: 'Waiting for you', confirmed: 'Confirmed', needs_review: 'Needs review' };
export const CONFIRM_TEXT = 'Confirm this plan? Shots will follow it. You can reopen it later.';
export const REOPEN_PLAN_TEXT = 'Reopen the plan? Shots made from it will be marked for review. Nothing is redone.';

export interface CoverageWarning {
  code: string;
  message: string;
}

/** `director.coverage` warnings, refetched when `version` changes; empty on failure. */
export function useCoverageWarnings(projectId: string, version: number): CoverageWarning[] {
  const [w, setW] = useState<CoverageWarning[]>([]);
  useEffect(() => {
    let cancelled = false;
    getKine()
      .query('director.coverage', {}, `project:${projectId}`)
      .then((r) => {
        if (!cancelled) setW(r.warnings);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, version]);
  return w;
}

export function PlanView({ plan, status }: { plan: ScenePlan; status: string | null }) {
  return (
    <div className="k-section" data-scene="plan">
      <div className="k-overline">Plan</div>
      {status === null ? null : <span className="k-badge">{status}</span>}
      <div className="k-prop">
        <span className="k-prop__label">Intent</span>
        <span className="k-prop__value">{plan.intent}</span>
      </div>
      <div className="k-overline">Coverage</div>
      <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {plan.coverage.map((c, i) => (
          <li key={i} data-testid="plan-row">
            <div>
              {c.purpose} <span className="k-mini">{c.framing}</span> <span className="k-mini">{cameraLockLabel(c.camera)}</span>
              {plan.signatureShot?.index === i ? <> <span className="k-badge">Signature</span></> : null}
            </div>
            <div className="k-node__sub" style={{ whiteSpace: 'normal' }}>{c.reason}</div>
          </li>
        ))}
      </ol>
      {plan.moveVariety === '' ? null : (
        <div className="k-prop">
          <span className="k-prop__label">Move variety</span>
          <span className="k-prop__value">{plan.moveVariety}</span>
        </div>
      )}
    </div>
  );
}

export function PlanForm({ draft, error, busy, onChange, onSave, onCancel }: { draft: PlanDraft; error: string | null; busy: boolean; onChange(d: PlanDraft): void; onSave(): void; onCancel(): void }) {
  const setRow = (i: number, patch: Partial<PlanRow>): void => onChange({ ...draft, rows: draft.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <div className="k-section" data-scene="plan-form">
      <div className="k-overline">Plan</div>
      <TextField label="Intent" value={draft.intent} onChange={(v) => onChange({ ...draft, intent: v })} />
      <RadioGroup aria-label="Signature shot" value={draft.signature === null ? '' : String(draft.signature)} onChange={(v) => onChange({ ...draft, signature: Number(v) })}>
        <div className={css['rows']}>
          {draft.rows.map((r, i) => (
            <div key={i} className={css['row']} data-testid="plan-form-row">
              <span className="k-field__label">Shot {i + 1}</span>
              <TextField aria-label={`Purpose ${i + 1}`} placeholder="Purpose" value={r.purpose} onChange={(v) => setRow(i, { purpose: v })} />
              <TextField aria-label={`Framing ${i + 1}`} placeholder="Framing" value={r.framing} onChange={(v) => setRow(i, { framing: v })} />
              <Select aria-label={`Camera ${i + 1}`} selectedKey={lockValue(r.camera)} onSelectionChange={(k) => setRow(i, { camera: lockFromValue(String(k)) })}>
                <SelectItem id="static" textValue={CAMERA_STATIC_LABEL}>{CAMERA_STATIC_LABEL}</SelectItem>
                {CAMERA_MOVES.map((m) => (
                  <SelectItem key={m} id={m} textValue={CAMERA_MOVE_LABELS[m]}>{CAMERA_MOVE_LABELS[m]}</SelectItem>
                ))}
              </Select>
              <TextField aria-label={`Reason ${i + 1}`} placeholder="Reason" value={r.reason} onChange={(v) => setRow(i, { reason: v })} />
              <Radio value={String(i)} aria-label={`Signature ${i + 1}`}>Signature</Radio>
              <div className={css['actions']}>
                <Button variant="secondary" size="sm" isDisabled={i === 0} onPress={() => onChange(moveRow(draft, i, -1))}>Move up</Button>
                <Button variant="secondary" size="sm" isDisabled={i === draft.rows.length - 1} onPress={() => onChange(moveRow(draft, i, 1))}>Move down</Button>
                <Button variant="secondary" size="sm" onPress={() => onChange(removeRow(draft, i))}>Remove</Button>
              </div>
            </div>
          ))}
        </div>
      </RadioGroup>
      <div>
        <Button variant="secondary" size="sm" onPress={() => onChange({ ...draft, rows: [...draft.rows, emptyPlanRow()] })}>Add</Button>
      </div>
      <TextField label="Move variety" value={draft.moveVariety} onChange={(v) => onChange({ ...draft, moveVariety: v })} />
      {error === null ? null : (
        <div className="k-field k-field--error">
          <span className="k-field__help" role="alert">{error}</span>
        </div>
      )}
      <div className={css['actions']}>
        <Button variant="primary" isDisabled={busy} onPress={onSave}>Save</Button>
        <Button variant="secondary" onPress={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

export function PlanConfirmDialog({ confirmed, onCancel, onConfirm }: { confirmed: boolean; onCancel(): void; onConfirm(): void }) {
  return (
    <Modal isOpen onOpenChange={(o) => { if (!o) onCancel(); }} className={`react-aria-Modal ${css['confirm'] ?? ''}`}>
      <Dialog role={ALERT_DIALOG}>
        <Heading slot="title">{confirmed ? 'Reopen plan?' : 'Confirm plan?'}</Heading>
        <DialogBody>
          <Text>{confirmed ? REOPEN_PLAN_TEXT : CONFIRM_TEXT}</Text>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" autoFocus onPress={onCancel}>Cancel</Button>
          <Button variant="primary" onPress={onConfirm}>{confirmed ? 'Reopen plan' : 'Confirm plan'}</Button>
        </DialogFooter>
      </Dialog>
    </Modal>
  );
}

export function CoverageNotes({ warnings }: { warnings: readonly CoverageWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <div className="k-section" data-scene="coverage-notes">
      <div className="k-overline">Coverage notes</div>
      {warnings.map((w, i) => (
        <div key={i} className="k-node__sub" style={{ whiteSpace: 'normal' }}>{w.message}</div>
      ))}
    </div>
  );
}

export function PlanTab({ sceneId, projectId, plan, planStage, hasBible, onChanged }: { sceneId: string; projectId: string; plan: ScenePlan | null; planStage: string | null; hasBible: boolean; onChanged(): void }) {
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [version, setVersion] = useState(0);
  const warnings = useCoverageWarnings(projectId, version);
  const send: PlanSend = (type, payload) => getKine().command(type, payload as never, `project:${projectId}`);
  const done = (): void => {
    setVersion((v) => v + 1);
    onChanged();
  };
  const run = async (fn: () => Promise<{ ok: true } | { error: string }>, after?: () => void): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await fn();
    setBusy(false);
    if ('error' in r) setError(r.error);
    else after?.();
  };
  const confirmed = planStage === 'confirmed';
  const errorLine = error === null ? null : (
    <div className="k-field k-field--error">
      <span className="k-field__help" role="alert">{error}</span>
    </div>
  );
  if (draft !== null) {
    return (
      <PlanForm draft={draft} error={error} busy={busy} onChange={setDraft} onCancel={() => { setDraft(null); setError(null); }} onSave={() => void run(() => savePlanFlow(sceneId, draft, send, done), () => setDraft(null))} />
    );
  }
  if (plan === null) {
    const writeBtn = (
      <Button variant="primary" isDisabled={busy || !hasBible} aria-busy={busy} onPress={() => void run(() => planCommand('scene.writePlan', { sceneId }, send, done))}>
        {busy ? 'Writing…' : 'Write with Claude'}
      </Button>
    );
    return (
      <>
        <div className="k-section" data-scene="plan-empty">
          <div className="k-overline">Plan</div>
          <div className="k-node__sub" style={{ whiteSpace: 'normal' }}>No plan yet.</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {hasBible ? writeBtn : (
              <TooltipTrigger>
                {writeBtn}
                <Tooltip>Write the scene bible first.</Tooltip>
              </TooltipTrigger>
            )}
            <Button variant="secondary" isDisabled={busy} onPress={() => setDraft(emptyPlanDraft())}>Write by hand</Button>
          </div>
          {errorLine}
        </div>
        <CoverageNotes warnings={warnings} />
      </>
    );
  }
  return (
    <>
      <PlanView plan={plan} status={planStage === null ? null : (PLAN_STATUS[planStage] ?? null)} />
      <div className="k-section">
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="secondary" onPress={() => setDraft(draftFromPlan(plan))}>Edit</Button>
          {confirmed ? (
            <Button variant="secondary" isDisabled={busy} onPress={() => setDialog(true)}>Reopen plan</Button>
          ) : (
            <Button variant="primary" isDisabled={busy} onPress={() => setDialog(true)}>Confirm plan</Button>
          )}
        </div>
        {errorLine}
      </div>
      <CoverageNotes warnings={warnings} />
      {dialog ? (
        <PlanConfirmDialog
          confirmed={confirmed}
          onCancel={() => setDialog(false)}
          onConfirm={() => {
            setDialog(false);
            void run(() => planCommand(confirmed ? 'scene.reopenPlan' : 'scene.confirmPlan', { sceneId }, send, done));
          }}
        />
      ) : null}
    </>
  );
}
