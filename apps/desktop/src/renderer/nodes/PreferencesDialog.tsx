// The Film node's Preferences dialog (V3-T11, DL-111 (3)–(6), A-V3-T11-1): Video type, "What the director needs" with each value's
// source, and the benchmark note. Save sends only touched fields. The load/save steps are plain functions over the bridge client.
import { Delayed } from '../app/useDelayedFlag';
import { useEffect, useReducer, useState } from 'react';
import { useDraftDefault } from '../canvas/GenerationForm';
import { parsePromptSwitches, VIDEO_TYPES, type PromptSwitches, type QueryMap, type VideoType } from '@kine/schema';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Select, SelectItem, Switch, TextArea } from '../ui/kit';
import { getKine } from '../kine';
import { useKine } from '../store';
import styles from './PreferencesDialog.module.css';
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

const Alert = ({ error }: { error: string | null }) => (error === null ? null : <span className={styles.error} role="alert">{error}</span>);

/** The confirm shown after picking another video type: its Escape is its Cancel (back to Preferences). */
export function ConfirmView({ s, onCancel, onChange }: { s: DialogState; onCancel(): void; onChange(): void }) {
  return (
    <Dialog role="alertdialog">
      <Heading slot="title">Change the video type?</Heading>
      <DialogBody>
        <p className={styles.text}>Change the video type? Director plans made so far will be marked for review. Nothing is redone.</p>
        <Alert error={s.error} />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" isDisabled={s.busy} onPress={onChange}>
          Change
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

export function PreferencesView({ s, dispatch, onSave, onClose, draftFirst = true, onDraftFirst, carry = true, onCarry, switches = { ownershipSentences: true, constantsBlock: true }, onSwitch }: { s: DialogState; dispatch(a: Action): void; onSave(): void; onClose(): void; draftFirst?: boolean; onDraftFirst?(v: boolean): void; carry?: boolean; onCarry?(v: boolean): void; switches?: PromptSwitches; onSwitch?(key: keyof PromptSwitches, v: boolean): void }) {
  const prefs = s.prefs;
  if (prefs === null) {
    return (
      <DialogBody>
        {s.error === null ? <Delayed><p className={styles.text}>Loading…</p></Delayed> : <Alert error={s.error} />}
      </DialogBody>
    );
  }
  const { inputs, sources } = inputsOf(prefs);
  const rows = s.custom ?? customRowsOf(prefs);
  const bv = s.bench ?? { learn: prefs.benchmark?.learn ?? '', avoid: prefs.benchmark?.avoid ?? '' };
  return (
    <>
      <DialogBody>
        <div className={styles.body}>
          <Select
            label="Video type"
            autoFocus
            selectedKey={prefs.videoType}
            onSelectionChange={(k) => k !== prefs.videoType && dispatch({ t: 'ask', type: String(k) as VideoType })}
          >
            {VIDEO_TYPES.map((t) => (
              <SelectItem key={t} id={t}>
                {typeLabel(t)}
              </SelectItem>
            ))}
          </Select>
          <div data-section="draft-first">
            <Switch aria-label="Draft first" isSelected={draftFirst} onChange={(v) => onDraftFirst?.(v)} description="Make a cheap draft first, then finalize the one you like.">
              Draft first
            </Switch>
          </div>
          <div data-section="carry-continuity">
            <Switch aria-label="Carry continuity" isSelected={carry} onChange={(v) => onCarry?.(v)} description="Carry the previous shot's end state into the next shot's prompt.">
              Carry continuity
            </Switch>
          </div>
          <div className={styles.switches} data-section="prompt-switches">
            <Switch aria-label="Ownership sentences" isSelected={switches.ownershipSentences} onChange={(v) => onSwitch?.('ownershipSentences', v)}>
              Ownership sentences
            </Switch>
            <Switch aria-label="Constants block" isSelected={switches.constantsBlock} onChange={(v) => onSwitch?.('constantsBlock', v)}>
              Constants block
            </Switch>
          </div>
          <PreferenceFields inputs={inputs} sources={sources} touched={s.touched} onTouch={(key, value) => dispatch({ t: 'touch', key, value })} custom={rows} onCustom={(r) => dispatch({ t: 'custom', rows: r })} />
          <div className={styles.section} data-section="benchmark">
            <span className={styles.sectionTitle}>Benchmark</span>
            <TextArea label="What to learn from references" value={bv.learn} onChange={(v) => dispatch({ t: 'bench', value: { ...bv, learn: v } })} />
            <TextArea label="What not to take" value={bv.avoid} onChange={(v) => dispatch({ t: 'bench', value: { ...bv, avoid: v } })} />
          </div>
          <Alert error={s.error} />
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={onClose}>
          Cancel
        </Button>
        <Button variant="primary" isDisabled={s.busy} onPress={onSave}>
          Save
        </Button>
      </DialogFooter>
    </>
  );
}

/** DUX2 (A-U6-4): touched fields, an edited custom list or an edited benchmark differ from the loaded state. */
export const prefsDirty = (s: DialogState): boolean => Object.keys(s.touched).length > 0 || s.custom !== null || s.bench !== null;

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
  const dirty = prefsDirty(s);
  return (
    <>
      <Modal isOpen isDirty={dirty} className={`react-aria-Modal ${styles.modal}`} onOpenChange={(open) => { if (!open) onClose(); }}>
        <Dialog>
          <Heading slot="title">Preferences</Heading>
          <PreferencesView s={s} dispatch={dispatch} onSave={() => void submit(kine, s, dispatch, onClose)} onClose={onClose} draftFirst={draftFirst ?? projectDefault} carry={carryOv ?? stored.carry} onCarry={(v) => { setCarryOv(v); void setCarryContinuity(kine, v).catch(fail); }} switches={{ ...stored.switches, ...swOv }} onSwitch={(k, v) => { setSwOv((o) => ({ ...o, [k]: v })); void setPromptSwitch(kine, k, v).catch(fail); }} onDraftFirst={(v) => { setDraftFirstState(v); void setDraftFirst(kine, v).catch((e: unknown) => dispatch({ t: 'error', message: errorText(e) })); }} />
        </Dialog>
      </Modal>
      {s.pendingType !== null ? (
        <Modal isOpen className={`react-aria-Modal ${styles.confirm}`} onOpenChange={(open) => { if (!open) dispatch({ t: 'cancel' }); }}>
          <ConfirmView s={s} onCancel={() => dispatch({ t: 'cancel' })} onChange={() => void confirmChange(kine, s, stream, dispatch)} />
        </Modal>
      ) : null}
    </>
  );
}
