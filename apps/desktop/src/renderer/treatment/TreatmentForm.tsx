// Treatment field editors (spec 13 Treatment dialog, V5-T13). Not drawn in the handoff: nearest pattern is PlanForm
// (`k-field` + `k-input`). Save is enabled only when the draft passes `TreatmentSchema`; it sends the whole validated object.
import type { ReactNode } from 'react';
import { TREATMENT_BEAT_KINDS, TreatmentSchema, type Treatment } from '@kine/schema';
import { Button, DialogBody, DialogFooter, NumberField, Radio, RadioGroup, Select, SelectItem, TextField } from '../ui/kit';
import styles from './TreatmentDialog.module.css';

export type TreatmentSend = (type: 'treatment.update', payload: { treatment: Treatment }) => Promise<unknown>;

const blankStructure = { name: '', outline: '', reason: '' };

export function blankTreatment(): Treatment {
  return {
    structures: [blankStructure, blankStructure, blankStructure],
    chosenIndex: 0,
    chosenReason: '',
    logline: '',
    subject: '',
    goal: '',
    openingQuestion: '',
    arc: { setup: '', turn: '', ending: '' },
    endingAnswer: '',
    benchmark: null,
    shotList: [],
    beats: [{ kind: 'hook', atSec: 0, text: '' }],
  };
}

/** The first problem of a draft, or null when it is valid. */
export function treatmentProblem(draft: unknown): string | null {
  const r = TreatmentSchema.safeParse(draft);
  if (r.success) return null;
  const i = r.error.issues[0];
  return i === undefined ? 'Invalid treatment.' : `${i.path.join('.') || 'treatment'}: ${i.message}`;
}

/** One `treatment.update` with the full validated object; an invalid draft sends nothing. */
export async function saveTreatment(draft: unknown, send: TreatmentSend): Promise<{ ok: true } | { error: string }> {
  const r = TreatmentSchema.safeParse(draft);
  if (!r.success) return { error: treatmentProblem(draft) ?? 'Invalid treatment.' };
  try {
    await send('treatment.update', { treatment: r.data });
    return { ok: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

function Text({ label, value, onChange }: { label: string; value: string; onChange(v: string): void }) {
  return <TextField label={label} value={value} onChange={onChange} />;
}

/** `children` is drawn at the end of the scrolling body (the findings). */
export function TreatmentForm({ draft, error, busy, onChange, onSave, onCancel, children }: { draft: Treatment; error: string | null; busy: boolean; onChange(t: Treatment): void; onSave(): void; onCancel(): void; children?: ReactNode }) {
  const problem = treatmentProblem(draft);
  const set = <K extends keyof Treatment>(k: K, v: Treatment[K]): void => onChange({ ...draft, [k]: v });
  const setStructure = (i: number, patch: Partial<Treatment['structures'][number]>): void =>
    set('structures', draft.structures.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const setBeat = (i: number, patch: Partial<Treatment['beats'][number]>): void => set('beats', draft.beats.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const setShot = (i: number, patch: Partial<Treatment['shotList'][number]>): void => set('shotList', draft.shotList.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const arc = (k: keyof Treatment['arc'], v: string): void => set('arc', { ...draft.arc, [k]: v });
  const bench = draft.benchmark;
  return (
    <>
      <DialogBody>
        <div className={`k-section ${styles['form']}`} data-testid="treatment-form">
          <div className="k-overline">Structures</div>
          <RadioGroup aria-label="Chosen structure" value={String(draft.chosenIndex)} onChange={(v) => set('chosenIndex', Number(v))}>
            {draft.structures.map((s, i) => (
              <div key={i} className={styles['row']} data-testid="treatment-structure">
                <Radio value={String(i)} aria-label={`Chosen structure ${i + 1}`}>Chosen</Radio>
                <TextField aria-label={`Structure name ${i + 1}`} placeholder="Name" value={s.name} onChange={(v) => setStructure(i, { name: v })} />
                <TextField aria-label={`Structure outline ${i + 1}`} placeholder="Outline" value={s.outline} onChange={(v) => setStructure(i, { outline: v })} />
                <TextField aria-label={`Structure reason ${i + 1}`} placeholder="Reason" value={s.reason} onChange={(v) => setStructure(i, { reason: v })} />
              </div>
            ))}
          </RadioGroup>
          <Text label="Why this structure" value={draft.chosenReason} onChange={(v) => set('chosenReason', v)} />
          <Text label="Logline" value={draft.logline} onChange={(v) => set('logline', v)} />
          <Text label="Subject" value={draft.subject} onChange={(v) => set('subject', v)} />
          <Text label="Goal" value={draft.goal} onChange={(v) => set('goal', v)} />
          <Text label="Opening question" value={draft.openingQuestion} onChange={(v) => set('openingQuestion', v)} />
          <Text label="Arc: setup" value={draft.arc.setup} onChange={(v) => arc('setup', v)} />
          <Text label="Arc: turn" value={draft.arc.turn} onChange={(v) => arc('turn', v)} />
          <Text label="Arc: ending" value={draft.arc.ending} onChange={(v) => arc('ending', v)} />
          <Text label="Ending answer" value={draft.endingAnswer} onChange={(v) => set('endingAnswer', v)} />
          <div className="k-overline">Benchmark</div>
          {bench === null ? (
            <div><Button variant="secondary" size="sm" onPress={() => set('benchmark', { learn: '', avoid: '' })}>Add benchmark</Button></div>
          ) : (
            <>
              <Text label="Learn" value={bench.learn} onChange={(v) => set('benchmark', { ...bench, learn: v })} />
              <Text label="Avoid" value={bench.avoid} onChange={(v) => set('benchmark', { ...bench, avoid: v })} />
              <div><Button variant="quiet" size="sm" className={styles['quietStart']} onPress={() => set('benchmark', null)}>Remove benchmark</Button></div>
            </>
          )}
          <div className="k-overline">Shot list</div>
          {draft.shotList.map((s, i) => (
            <div key={i} className={styles['row']} data-testid="treatment-shot">
              <TextField aria-label={`Shot ${i + 1}`} placeholder="Shot" value={s.shot} onChange={(v) => setShot(i, { shot: v })} />
              <TextField aria-label={`Shot reason ${i + 1}`} placeholder="Reason" value={s.reason} onChange={(v) => setShot(i, { reason: v })} />
              <Button variant="quiet" size="sm" onPress={() => set('shotList', draft.shotList.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
          <div><Button variant="secondary" size="sm" onPress={() => set('shotList', [...draft.shotList, { shot: '', reason: '', beatIndex: null }])}>Add shot</Button></div>
          <div className="k-overline">Beat sheet</div>
          {draft.beats.map((b, i) => (
            <div key={i} className={styles['row']} data-testid="treatment-beat">
              <Select aria-label={`Beat kind ${i + 1}`} selectedKey={b.kind} items={TREATMENT_BEAT_KINDS.map((k) => ({ id: k }))} onSelectionChange={(k) => setBeat(i, { kind: String(k) as Treatment['beats'][number]['kind'] })}>
                {(item) => <SelectItem id={item.id} textValue={item.id}>{item.id}</SelectItem>}
              </Select>
              <NumberField aria-label={`Beat second ${i + 1}`} minValue={0} value={b.atSec} onChange={(v) => { if (!Number.isNaN(v)) setBeat(i, { atSec: v }); }} />
              <TextField aria-label={`Beat text ${i + 1}`} placeholder="What happens" value={b.text} onChange={(v) => setBeat(i, { text: v })} />
              <Button variant="quiet" size="sm" isDisabled={draft.beats.length === 1} onPress={() => set('beats', draft.beats.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
          <div><Button variant="secondary" size="sm" onPress={() => set('beats', [...draft.beats, { kind: 'other', atSec: 0, text: '' }])}>Add beat</Button></div>
          {error === null ? null : (
            <div className="k-field k-field--error">
              <span className="k-field__help" role="alert">{error}</span>
            </div>
          )}
        </div>
        {children}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={onCancel}>Cancel</Button>
        <Button variant="primary" isDisabled={busy || problem !== null} onPress={onSave}>Save</Button>
      </DialogFooter>
    </>
  );
}
