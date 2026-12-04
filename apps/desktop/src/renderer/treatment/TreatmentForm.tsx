// Treatment field editors (spec 13 Treatment dialog, V5-T13). Not drawn in the handoff: nearest pattern is PlanForm
// (`k-field` + `k-input`). Save is enabled only when the draft passes `TreatmentSchema`; it sends the whole validated object.
import { TREATMENT_BEAT_KINDS, TreatmentSchema, type Treatment } from '@kine/schema';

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
  return (
    <label className="k-field">
      <span className="k-field__label">{label}</span>
      <span className="k-input"><input value={value} onChange={(e) => onChange(e.target.value)} /></span>
    </label>
  );
}

export function TreatmentForm({ draft, error, busy, onChange, onSave, onCancel }: { draft: Treatment; error: string | null; busy: boolean; onChange(t: Treatment): void; onSave(): void; onCancel(): void }) {
  const problem = treatmentProblem(draft);
  const set = <K extends keyof Treatment>(k: K, v: Treatment[K]): void => onChange({ ...draft, [k]: v });
  const setStructure = (i: number, patch: Partial<Treatment['structures'][number]>): void =>
    set('structures', draft.structures.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const setBeat = (i: number, patch: Partial<Treatment['beats'][number]>): void => set('beats', draft.beats.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const setShot = (i: number, patch: Partial<Treatment['shotList'][number]>): void => set('shotList', draft.shotList.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const arc = (k: keyof Treatment['arc'], v: string): void => set('arc', { ...draft.arc, [k]: v });
  const bench = draft.benchmark;
  return (
    <div className="k-section" data-testid="treatment-form">
      <div className="k-overline">Structures</div>
      {draft.structures.map((s, i) => (
        <div key={i} className="k-field" data-testid="treatment-structure">
          <label className="k-check">
            <input type="radio" name="treatment-chosen" aria-label={`Chosen structure ${i + 1}`} checked={draft.chosenIndex === i} onChange={() => set('chosenIndex', i)} />
            <span>Chosen</span>
          </label>
          <span className="k-input"><input aria-label={`Structure name ${i + 1}`} placeholder="Name" value={s.name} onChange={(e) => setStructure(i, { name: e.target.value })} /></span>
          <span className="k-input"><input aria-label={`Structure outline ${i + 1}`} placeholder="Outline" value={s.outline} onChange={(e) => setStructure(i, { outline: e.target.value })} /></span>
          <span className="k-input"><input aria-label={`Structure reason ${i + 1}`} placeholder="Reason" value={s.reason} onChange={(e) => setStructure(i, { reason: e.target.value })} /></span>
        </div>
      ))}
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
        <div><button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => set('benchmark', { learn: '', avoid: '' })}>Add benchmark</button></div>
      ) : (
        <>
          <Text label="Learn" value={bench.learn} onChange={(v) => set('benchmark', { ...bench, learn: v })} />
          <Text label="Avoid" value={bench.avoid} onChange={(v) => set('benchmark', { ...bench, avoid: v })} />
          <div><button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => set('benchmark', null)}>Remove benchmark</button></div>
        </>
      )}
      <div className="k-overline">Shot list</div>
      {draft.shotList.map((s, i) => (
        <div key={i} className="k-field" data-testid="treatment-shot">
          <span className="k-input"><input aria-label={`Shot ${i + 1}`} placeholder="Shot" value={s.shot} onChange={(e) => setShot(i, { shot: e.target.value })} /></span>
          <span className="k-input"><input aria-label={`Shot reason ${i + 1}`} placeholder="Reason" value={s.reason} onChange={(e) => setShot(i, { reason: e.target.value })} /></span>
          <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => set('shotList', draft.shotList.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <div><button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => set('shotList', [...draft.shotList, { shot: '', reason: '', beatIndex: null }])}>Add shot</button></div>
      <div className="k-overline">Beat sheet</div>
      {draft.beats.map((b, i) => (
        <div key={i} className="k-field" data-testid="treatment-beat">
          <span className="k-sel">
            <select aria-label={`Beat kind ${i + 1}`} value={b.kind} onChange={(e) => setBeat(i, { kind: e.target.value as Treatment['beats'][number]['kind'] })}>
              {TREATMENT_BEAT_KINDS.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
          </span>
          <span className="k-input"><input type="number" min={0} aria-label={`Beat second ${i + 1}`} value={b.atSec} onChange={(e) => setBeat(i, { atSec: e.target.valueAsNumber })} /></span>
          <span className="k-input"><input aria-label={`Beat text ${i + 1}`} placeholder="What happens" value={b.text} onChange={(e) => setBeat(i, { text: e.target.value })} /></span>
          <button type="button" className="k-btn k-btn--secondary k-btn--sm" disabled={draft.beats.length === 1} onClick={() => set('beats', draft.beats.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <div><button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => set('beats', [...draft.beats, { kind: 'other', atSec: 0, text: '' }])}>Add beat</button></div>
      {error === null ? null : (
        <div className="k-field k-field--error">
          <span className="k-field__help" role="alert">{error}</span>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="k-btn k-btn--primary" disabled={busy || problem !== null} onClick={onSave}>Save</button>
        <button type="button" className="k-btn k-btn--secondary" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
