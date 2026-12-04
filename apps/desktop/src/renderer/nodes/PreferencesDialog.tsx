// The Film node's Preferences dialog (V3-T11, DL-111 (3)–(6), A-V3-T11-1): Video type, "What the director needs" with each value's
// source, and the benchmark note. Save sends only touched fields. The load/save steps are plain functions over the bridge client.
import { useEffect, useReducer, useState } from 'react';
import { useDraftDefault } from '../canvas/GenerationForm';
import { parsePromptSwitches, VIDEO_TYPES, type PromptSwitches, type QueryMap, type VideoType } from '@kine/schema';
import { Button, TextArea } from '../ui';
import { Dialog } from '../sheets/Dialog';
import { getKine } from '../kine';
import { useKine } from '../store';
import { customFields, PreferenceFields, touchedFields, type CustomRow, type FieldInput } from '../home/PreferenceFields';

export type Prefs = QueryMap['project.preferences']['result'];
type Source = Prefs['fields'][number]['source'];
/** The slice of the bridge client the dialog uses (a stub in tests). */
export interface PrefsClient {
  query(name: 'project.preferences', payload: Record<string, never>, stream: string): Promise<Prefs>;
  command(name: 'project.setPreferences', payload: { fields?: Record<string, unknown>; custom?: Array<{ key: string; label: string; value: unknown }> }): Promise<unknown>;
  command(name: 'project.setVideoType', payload: { videoType: VideoType }): Promise<unknown>;
  command(name: 'project.setDraftDefault', payload: { draftFirst: boolean }): Promise<unknown>;
  command(name: 'project.setCarryContinuity', payload: { on: boolean }): Promise<unknown>;
  command(name: 'project.setPromptSwitches', payload: { ownershipSentences?: boolean; constantsBlock?: boolean }): Promise<unknown>;
  command(name: 'project.setBenchmark', payload: { learn: string; avoid: string }): Promise<unknown>;
}

export const typeLabel = (t: string): string => {
  const s = t.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Resolved fields as form inputs (value as the default) plus their sources; `choice` options come from the profile. */
export function inputsOf(p: Prefs): { inputs: FieldInput[]; sources: Record<string, Source> } {
  const sources: Record<string, Source> = {};
  const inputs = p.fields.map((f): FieldInput => {
    sources[f.key] = f.source;
    const opts = p.profile.inputs.find((i) => i.key === f.key)?.options;
    return { key: f.key, label: f.label, type: f.type, why: f.why, default: f.value, ...(opts === undefined ? {} : { options: opts }) };
  });
  return { inputs, sources };
}

export const customRowsOf = (p: Prefs): CustomRow[] => p.custom.map((c, i) => ({ id: i + 1, label: c.label, value: typeof c.value === 'string' ? c.value : c.value == null ? '' : String(c.value) }));

export interface Edits {
  touched: Record<string, unknown>;
  /** `null` while the custom rows are untouched. */
  custom: CustomRow[] | null;
  /** `null` while the benchmark is untouched. */
  benchmark: { learn: string; avoid: string } | null;
}

/** Sends only what was edited: touched fields and/or the custom list to `project.setPreferences`, the trimmed benchmark to `project.setBenchmark`. */
export async function saveEdits(kine: PrefsClient, inputs: readonly FieldInput[], e: Edits): Promise<void> {
  const fields = touchedFields(inputs, e.touched);
  const payload: { fields?: Record<string, unknown>; custom?: Array<{ key: string; label: string; value: unknown }> } = {};
  if (Object.keys(fields).length > 0) payload.fields = fields;
  if (e.custom !== null) payload.custom = customFields(e.custom, inputs.map((i) => i.key));
  if (payload.fields !== undefined || payload.custom !== undefined) await kine.command('project.setPreferences', payload);
  if (e.benchmark !== null) await kine.command('project.setBenchmark', { learn: e.benchmark.learn.trim(), avoid: e.benchmark.avoid.trim() });
}

/** Confirmed type switch: `project.setVideoType`, then the refetched preferences (defaults of the new type). */
export async function changeType(kine: PrefsClient, videoType: VideoType, stream: string): Promise<Prefs> {
  await kine.command('project.setVideoType', { videoType });
  return kine.query('project.preferences', {}, stream);
}

/** The Draft first row (DL-115): a change is saved at once. */
export const setDraftFirst = (kine: PrefsClient, draftFirst: boolean): Promise<unknown> => kine.command('project.setDraftDefault', { draftFirst });

/** Carry continuity (DL-119) and the two prompt switches (Q-V10-2): each change is saved at once. */
export const setCarryContinuity = (kine: PrefsClient, on: boolean): Promise<unknown> => kine.command('project.setCarryContinuity', { on });
export const setPromptSwitch = (kine: PrefsClient, key: keyof PromptSwitches, on: boolean): Promise<unknown> => kine.command('project.setPromptSwitches', { [key]: on });

/** The project's `settings_json` as the store holds it: carry continuity (absent = on) and the prompt switches (absent = on). */
function useProjectSwitches(): { carry: boolean; switches: PromptSwitches } {
  const settings = useKine((st) => {
    const id = st.ui.projectId;
    return id === null ? undefined : (st.entities['project']?.[id] as { settings?: { carryContinuity?: boolean } } | undefined)?.settings;
  });
  return { carry: settings?.carryContinuity ?? true, switches: parsePromptSwitches(settings) };
}

export const errorText = (err: unknown): string => (err instanceof Error && err.message !== '' ? err.message : 'The preferences could not be saved');

/** The opening load: `project.preferences` lands in the state, or its refusal does. */
export function loadPrefs(kine: PrefsClient, stream: string, dispatch: (a: Action) => void): Promise<void> {
  return kine.query('project.preferences', {}, stream).then(
    (prefs) => dispatch({ t: 'loaded', prefs }),
    (e: unknown) => dispatch({ t: 'error', message: errorText(e) }),
  );
}

export interface DialogState {
  prefs: Prefs | null;
  touched: Record<string, unknown>;
  custom: CustomRow[] | null;
  bench: { learn: string; avoid: string } | null;
  pendingType: VideoType | null;
  error: string | null;
  busy: boolean;
}
export const initialState: DialogState = { prefs: null, touched: {}, custom: null, bench: null, pendingType: null, error: null, busy: false };
export type Action =
  | { t: 'loaded'; prefs: Prefs }
  | { t: 'error'; message: string }
  | { t: 'busy' }
  | { t: 'idle' }
  | { t: 'ask'; type: VideoType }
  | { t: 'cancel' }
  | { t: 'touch'; key: string; value: unknown }
  | { t: 'custom'; rows: CustomRow[] }
  | { t: 'bench'; value: { learn: string; avoid: string } };

export function reduce(s: DialogState, a: Action): DialogState {
  switch (a.t) {
    case 'loaded':
      return { ...s, prefs: a.prefs, pendingType: null, busy: false, error: null };
    case 'error':
      return { ...s, error: a.message, busy: false };
    case 'busy':
      return { ...s, busy: true, error: null };
    case 'idle':
      return { ...s, busy: false };
    case 'ask':
      return { ...s, pendingType: a.type };
    case 'cancel':
      return { ...s, pendingType: null, error: null };
    case 'touch':
      return { ...s, touched: { ...s.touched, [a.key]: a.value } };
    case 'custom':
      return { ...s, custom: a.rows };
    case 'bench':
      return { ...s, bench: a.value };
  }
}

/** Change: `project.setVideoType`, then the new type's defaults (or the engine's refusal) land in the state. */
export async function confirmChange(kine: PrefsClient, s: DialogState, stream: string, dispatch: (a: Action) => void): Promise<void> {
  if (s.pendingType === null) return;
  dispatch({ t: 'busy' });
  try {
    dispatch({ t: 'loaded', prefs: await changeType(kine, s.pendingType, stream) });
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e) });
  }
}

/** Save: sends the edits, then closes; a refusal stays in the dialog. */
export async function submit(kine: PrefsClient, s: DialogState, dispatch: (a: Action) => void, onClose: () => void): Promise<void> {
  if (s.prefs === null) return;
  dispatch({ t: 'busy' });
  try {
    await saveEdits(kine, inputsOf(s.prefs).inputs, { touched: s.touched, custom: s.custom, benchmark: s.bench });
    dispatch({ t: 'idle' });
    onClose();
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e) });
  }
}

const Alert = ({ error }: { error: string | null }) => (error === null ? null : <span className="k-field__help" role="alert">{error}</span>);

/** The confirm shown after picking another video type. */
export function ConfirmView({ s, onCancel, onChange }: { s: DialogState; onCancel(): void; onChange(): void }) {
  return (
    <>
      <p className="k-dialog__text">Change the video type? Director plans made so far will be marked for review. Nothing is redone.</p>
      <Alert error={s.error} />
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--ghost" onClick={onCancel}>
          Cancel
        </button>
        <Button variant="primary" disabled={s.busy} onClick={onChange}>
          Change
        </Button>
      </div>
    </>
  );
}

export function PreferencesView({ s, dispatch, onSave, onClose, draftFirst = true, onDraftFirst, carry = true, onCarry, switches = { ownershipSentences: true, constantsBlock: true }, onSwitch }: { s: DialogState; dispatch(a: Action): void; onSave(): void; onClose(): void; draftFirst?: boolean; onDraftFirst?(v: boolean): void; carry?: boolean; onCarry?(v: boolean): void; switches?: PromptSwitches; onSwitch?(key: keyof PromptSwitches, v: boolean): void }) {
  const prefs = s.prefs;
  if (prefs === null) return s.error === null ? <p className="k-dialog__text">Loading…</p> : <Alert error={s.error} />;
  const { inputs, sources } = inputsOf(prefs);
  const rows = s.custom ?? customRowsOf(prefs);
  const bv = s.bench ?? { learn: prefs.benchmark?.learn ?? '', avoid: prefs.benchmark?.avoid ?? '' };
  return (
    <>
      <div className="k-field">
        <label className="k-field__label" htmlFor="pref-video-type">
          Video type
        </label>
        <select id="pref-video-type" className="k-sel" value={prefs.videoType} onChange={(e) => e.target.value !== prefs.videoType && dispatch({ t: 'ask', type: e.target.value as VideoType })}>
          {VIDEO_TYPES.map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
        </select>
      </div>
      <div className="k-field" data-section="draft-first">
        <label className="k-field__label">
          <input type="checkbox" aria-label="Draft first" className="k-check" checked={draftFirst} onChange={(e) => onDraftFirst?.(e.target.checked)} />
          Draft first
        </label>
        <span className="k-field__help">Make a cheap draft first, then finalize the one you like.</span>
      </div>
      <div className="k-field" data-section="carry-continuity">
        <label className="k-field__label">
          <input type="checkbox" aria-label="Carry continuity" className="k-check" checked={carry} onChange={(e) => onCarry?.(e.target.checked)} />
          Carry continuity
        </label>
        <span className="k-field__help">Carry the previous shot's end state into the next shot's prompt.</span>
      </div>
      <div className="k-field" data-section="prompt-switches">
        <label className="k-field__label">
          <input type="checkbox" aria-label="Ownership sentences" className="k-check" checked={switches.ownershipSentences} onChange={(e) => onSwitch?.('ownershipSentences', e.target.checked)} />
          Ownership sentences
        </label>
        <label className="k-field__label">
          <input type="checkbox" aria-label="Constants block" className="k-check" checked={switches.constantsBlock} onChange={(e) => onSwitch?.('constantsBlock', e.target.checked)} />
          Constants block
        </label>
      </div>
      <PreferenceFields inputs={inputs} sources={sources} touched={s.touched} onTouch={(key, value) => dispatch({ t: 'touch', key, value })} custom={rows} onCustom={(r) => dispatch({ t: 'custom', rows: r })} />
      <div className="k-section" data-section="benchmark">
        <span className="k-field__label">Benchmark</span>
        <div className="k-field">
          <label className="k-field__label" htmlFor="pref-bench-learn">
            What to learn from references
          </label>
          <TextArea id="pref-bench-learn" value={bv.learn} onChange={(e) => dispatch({ t: 'bench', value: { ...bv, learn: e.target.value } })} />
        </div>
        <div className="k-field">
          <label className="k-field__label" htmlFor="pref-bench-avoid">
            What not to take
          </label>
          <TextArea id="pref-bench-avoid" value={bv.avoid} onChange={(e) => dispatch({ t: 'bench', value: { ...bv, avoid: e.target.value } })} />
        </div>
      </div>
      <Alert error={s.error} />
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--ghost" onClick={onClose}>
          Cancel
        </button>
        <Button variant="primary" disabled={s.busy} onClick={onSave}>
          Save
        </Button>
      </div>
    </>
  );
}

/** Opens by loading `project.preferences`; the state machine is `reduce`, the effects are `confirmChange` and `submit`. */
export function PreferencesDialog({ onClose, client }: { onClose(): void; client?: PrefsClient }) {
  const kine = client ?? (getKine() as unknown as PrefsClient);
  const projectId = useKine((st) => st.ui.projectId);
  const stream = `project:${projectId ?? ''}`;
  const [s, dispatch] = useReducer(reduce, initialState);
  const projectDefault = useDraftDefault();
  const [draftFirst, setDraftFirstState] = useState<boolean | null>(null);
  const stored = useProjectSwitches();
  const [carryOv, setCarryOv] = useState<boolean | null>(null);
  const [swOv, setSwOv] = useState<Partial<PromptSwitches>>({});
  const fail = (e: unknown): void => dispatch({ t: 'error', message: errorText(e) });
  useEffect(() => {
    loadPrefs(kine, stream, dispatch);
  }, [kine, stream]);
  if (s.pendingType !== null) {
    return (
      <Dialog title="Change the video type?" onClose={() => dispatch({ t: 'cancel' })} width={460}>
        <ConfirmView s={s} onCancel={() => dispatch({ t: 'cancel' })} onChange={() => void confirmChange(kine, s, stream, dispatch)} />
      </Dialog>
    );
  }
  return (
    <Dialog title="Preferences" onClose={onClose} width={560}>
      <PreferencesView s={s} dispatch={dispatch} onSave={() => void submit(kine, s, dispatch, onClose)} onClose={onClose} draftFirst={draftFirst ?? projectDefault} carry={carryOv ?? stored.carry} onCarry={(v) => { setCarryOv(v); void setCarryContinuity(kine, v).catch(fail); }} switches={{ ...stored.switches, ...swOv }} onSwitch={(k, v) => { setSwOv((o) => ({ ...o, [k]: v })); void setPromptSwitch(kine, k, v).catch(fail); }} onDraftFirst={(v) => { setDraftFirstState(v); void setDraftFirst(kine, v).catch((e: unknown) => dispatch({ t: 'error', message: errorText(e) })); }} />
    </Dialog>
  );
}
