// The Film node's Style dialog (V3-T12, DL-104, DL-111, A-V3-T12-1): pick the test image from `style.candidates`, fill or derive the
// six axis texts, lock the style (`style.lock`, a confirm when a lock exists) and switch style text for asset images and video prompts
// (`style.setPolicy`). The state machine is `reduce`; the effects are plain functions over the bridge client.
import { useEffect, useReducer } from 'react';
import { STYLE_AXES, type CommandMap, type QueryMap } from '@kine/schema';
import { Badge, Button, Input, TextArea } from '../ui';
import { Dialog } from '../sheets/Dialog';
import { getKine } from '../kine';
import { useKine } from '../store';
import { imageUrl } from '../cards/GenerationCard';
import styles from './StyleDialog.module.css';

export type Prefs = QueryMap['project.preferences']['result'];
export type Candidates = QueryMap['style.candidates']['result'];
export type Axis = (typeof STYLE_AXES)[number];
export type Axes = Record<Axis, string>;
type Policy = Prefs['stylePolicy'];

/** The slice of the bridge client the dialog uses (a stub in tests). */
export interface StyleClient {
  query(name: 'project.preferences', payload: Record<string, never>, stream: string): Promise<Prefs>;
  query(name: 'style.candidates', payload: Record<string, never>, stream: string): Promise<Candidates>;
  command(name: 'style.lock', payload: CommandMap['style.lock']['payload']): Promise<CommandMap['style.lock']['result']>;
  command(name: 'style.setPolicy', payload: CommandMap['style.setPolicy']['payload']): Promise<CommandMap['style.setPolicy']['result']>;
  command(name: 'style.derive', payload: CommandMap['style.derive']['payload']): Promise<CommandMap['style.derive']['result']>;
}

export const AXIS_LABEL: Record<Axis, string> = { lens: 'Lens', light: 'Light', palette: 'Palette', filmLook: 'Film look', texture: 'Texture', pace: 'Pace' };
const EMPTY_AXES: Axes = { lens: '', light: '', palette: '', filmLook: '', texture: '', pace: '' };

/** The Film node's label. */
export const styleLabel = (lock: { version: number } | null | undefined): string => (lock == null ? 'Style: Not locked' : `Style: Locked v${lock.version}`);

export interface StyleState {
  prefs: Prefs | null;
  candidates: Candidates['assets'];
  imageId: string | null;
  axes: Axes | null;
  description: string;
  confirming: boolean;
  policy: Policy | null;
  error: string | null;
  busy: boolean;
}
export const initialState: StyleState = { prefs: null, candidates: [], imageId: null, axes: null, description: '', confirming: false, policy: null, error: null, busy: false };
export type Action =
  | { t: 'loaded'; prefs: Prefs; candidates: Candidates }
  | { t: 'error'; message: string }
  | { t: 'busy' }
  | { t: 'idle' }
  | { t: 'image'; id: string }
  | { t: 'axis'; key: Axis; value: string }
  | { t: 'axes'; axes: Axes }
  | { t: 'description'; value: string }
  | { t: 'ask' }
  | { t: 'cancel' }
  | { t: 'policy'; policy: Policy };

export function reduce(s: StyleState, a: Action): StyleState {
  switch (a.t) {
    case 'loaded': {
      const lock = a.prefs.styleLock;
      return { ...s, prefs: a.prefs, candidates: a.candidates.assets, imageId: lock?.imageAssetId ?? null, axes: lock === null ? { ...EMPTY_AXES } : { ...lock.axes }, policy: a.prefs.stylePolicy, confirming: false, busy: false, error: null };
    }
    case 'error':
      return { ...s, error: a.message, busy: false, confirming: false };
    case 'busy':
      return { ...s, busy: true, error: null };
    case 'idle':
      return { ...s, busy: false };
    case 'image':
      return { ...s, imageId: a.id };
    case 'axis':
      return { ...s, axes: { ...(s.axes ?? EMPTY_AXES), [a.key]: a.value } };
    case 'axes':
      return { ...s, axes: a.axes, busy: false };
    case 'description':
      return { ...s, description: a.value };
    case 'ask':
      return { ...s, confirming: true };
    case 'cancel':
      return { ...s, confirming: false, error: null };
    case 'policy':
      return { ...s, policy: a.policy, busy: false };
  }
}

export const errorText = (err: unknown, fallback: string): string => (err instanceof Error && err.message !== '' ? err.message : fallback);
export const axesComplete = (axes: Axes | null): axes is Axes => axes !== null && STYLE_AXES.every((k) => axes[k].trim() !== '');
export const canLock = (s: StyleState): boolean => s.imageId !== null && axesComplete(s.axes);

export async function loadStyle(kine: StyleClient, stream: string, dispatch: (a: Action) => void): Promise<void> {
  try {
    const [prefs, candidates] = await Promise.all([kine.query('project.preferences', {}, stream), kine.query('style.candidates', {}, stream)]);
    dispatch({ t: 'loaded', prefs, candidates });
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e, 'The style could not be loaded') });
  }
}

/** Lock style: the first lock sends at once; a relock asks first. */
export function requestLock(s: StyleState, dispatch: (a: Action) => void, send: () => void): void {
  if (!canLock(s)) return;
  if (s.prefs?.styleLock != null) dispatch({ t: 'ask' });
  else send();
}

/** `style.lock`, then the refetched preferences (the new version). */
export async function lockStyle(kine: StyleClient, s: StyleState, stream: string, dispatch: (a: Action) => void): Promise<void> {
  if (s.imageId === null || !axesComplete(s.axes)) return;
  dispatch({ t: 'busy' });
  try {
    const axes = Object.fromEntries(STYLE_AXES.map((k) => [k, (s.axes as Axes)[k].trim()])) as Axes;
    await kine.command('style.lock', { imageAssetId: s.imageId, axes });
    await loadStyle(kine, stream, dispatch);
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e, 'The style could not be locked') });
  }
}

/** Suggest axes: fills the inputs only; nothing is saved. */
export async function suggestAxes(kine: StyleClient, s: StyleState, dispatch: (a: Action) => void): Promise<void> {
  const description = s.description.trim();
  if (description === '' && s.imageId === null) return;
  dispatch({ t: 'busy' });
  try {
    const r = await kine.command('style.derive', { ...(description === '' ? {} : { description }), ...(s.imageId === null ? {} : { imageAssetId: s.imageId }) });
    dispatch({ t: 'axes', axes: { ...r.axes } });
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e, 'The axes could not be suggested') });
  }
}

/** One checkbox change sends only its own flag. */
export async function setPolicy(kine: StyleClient, flag: keyof Policy, on: boolean, dispatch: (a: Action) => void): Promise<void> {
  dispatch({ t: 'busy' });
  try {
    const r = await kine.command('style.setPolicy', { [flag]: on });
    dispatch({ t: 'policy', policy: r.stylePolicy });
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e, 'The setting could not be saved') });
  }
}

const Alert = ({ error }: { error: string | null }) => (error === null ? null : <span className="k-field__help" role="alert">{error}</span>);

export function ConfirmView({ s, onCancel, onLock }: { s: StyleState; onCancel(): void; onLock(): void }) {
  return (
    <>
      <p className="k-dialog__text">Lock this style? Shots made so far will be marked for review. Nothing is regenerated.</p>
      <Alert error={s.error} />
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--ghost" onClick={onCancel}>
          Cancel
        </button>
        <Button variant="primary" disabled={s.busy} onClick={onLock}>
          Lock style
        </Button>
      </div>
    </>
  );
}

export interface StyleViewProps {
  s: StyleState;
  projectId: string;
  dispatch(a: Action): void;
  onSuggest(): void;
  onLock(): void;
  onPolicy(flag: keyof Policy, on: boolean): void;
  onClose(): void;
}

export function StyleView({ s, projectId, dispatch, onSuggest, onLock, onPolicy, onClose }: StyleViewProps) {
  if (s.prefs === null) return s.error === null ? <p className="k-dialog__text">Loading…</p> : <Alert error={s.error} />;
  const lock = s.prefs.styleLock;
  const axes = s.axes ?? EMPTY_AXES;
  const policy = s.policy ?? s.prefs.stylePolicy;
  return (
    <>
      <div className="k-section" data-section="test-image">
        <span className="k-field__label">Test image</span>
        {s.candidates.length === 0 ? (
          <p className="k-dialog__text">Make or upload an image in this film first.</p>
        ) : (
          <div className={styles.grid}>
            {s.candidates.map((c) => (
              <button key={c.id} type="button" className={styles.thumb} aria-pressed={s.imageId === c.id} aria-label="Test image" onClick={() => dispatch({ t: 'image', id: c.id })}>
                <img className={styles.img} src={imageUrl(projectId, c.id)} alt="" />
                {lock?.imageAssetId === c.id ? <span className={styles.mark}><Badge tone="accent">Locked</Badge></span> : null}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="k-section" data-section="axes">
        <span className="k-field__label">Style axes</span>
        <div className="k-field">
          <label className="k-field__label" htmlFor="style-description">
            Describe the look
          </label>
          <TextArea id="style-description" value={s.description} onChange={(e) => dispatch({ t: 'description', value: e.target.value })} />
          <Button variant="secondary" disabled={s.busy || (s.description.trim() === '' && s.imageId === null)} onClick={onSuggest}>
            {s.busy ? 'Working…' : 'Suggest axes'}
          </Button>
        </div>
        {STYLE_AXES.map((k) => (
          <div className="k-field" key={k}>
            <label className="k-field__label" htmlFor={`style-axis-${k}`}>
              {AXIS_LABEL[k]}
            </label>
            <Input id={`style-axis-${k}`} maxLength={120} value={axes[k]} onChange={(e) => dispatch({ t: 'axis', key: k, value: e.target.value })} />
          </div>
        ))}
      </div>
      <div className="k-section" data-section="policy">
        <span className="k-field__label">Use style text in</span>
        <label className="k-field__label">
          <input type="checkbox" checked={policy.inAssetImages} disabled={s.busy} onChange={(e) => onPolicy('inAssetImages', e.target.checked)} /> Element and location images
        </label>
        <label className="k-field__label">
          <input type="checkbox" checked={policy.inVideoPrompts} disabled={s.busy} onChange={(e) => onPolicy('inVideoPrompts', e.target.checked)} /> Video prompts
        </label>
      </div>
      <Alert error={s.error} />
      <div className="k-dialog__actions">
        {lock === null ? null : <span className="k-field__help">Locked v{lock.version}</span>}
        <span className="k-spacer" />
        <button type="button" className="k-btn k-btn--ghost" onClick={onClose}>
          Close
        </button>
        <Button variant="primary" disabled={s.busy || !canLock(s)} onClick={onLock}>
          Lock style
        </Button>
      </div>
    </>
  );
}

export function StyleDialog({ onClose, onChanged, client }: { onClose(): void; onChanged?(): void; client?: StyleClient }) {
  const kine = client ?? (getKine() as unknown as StyleClient);
  const projectId = useKine((st) => st.ui.projectId) ?? '';
  const stream = `project:${projectId}`;
  const [s, dispatch] = useReducer(reduce, initialState);
  useEffect(() => {
    void loadStyle(kine, stream, dispatch);
  }, [kine, stream]);
  const lock = (): void => {
    void lockStyle(kine, s, stream, dispatch).then(() => onChanged?.());
  };
  if (s.confirming) {
    return (
      <Dialog title="Lock this style?" onClose={() => dispatch({ t: 'cancel' })} width={460}>
        <ConfirmView s={s} onCancel={() => dispatch({ t: 'cancel' })} onLock={lock} />
      </Dialog>
    );
  }
  return (
    <Dialog title="Style" onClose={onClose} width={560}>
      <StyleView s={s} projectId={projectId} dispatch={dispatch} onSuggest={() => void suggestAxes(kine, s, dispatch)} onLock={() => requestLock(s, dispatch, lock)} onPolicy={(f, on) => void setPolicy(kine, f, on, dispatch)} onClose={onClose} />
    </Dialog>
  );
}
