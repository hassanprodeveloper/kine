// Manual scene editing (C-09, A-V17-T17-1): an inline form on the Scene tab for the fields `scene.update` takes
// (slugline, summary, estimated duration). Built from `k-field` / `k-input`; the location stays with Edit with Claude.
import { useState } from 'react';

export interface SceneEditValues {
  slugline: string;
  summary: string;
  /** Seconds as typed; empty = no estimate. */
  duration: string;
}

export interface SceneEditChanges {
  slugline?: string | null;
  summary?: string | null;
  estDurationSec?: number | null;
}

/** The text of the duration field for a stored estimate. */
export const durationText = (sec: number | null): string => (sec === null ? '' : String(sec));

/** The `scene.update` fields that differ from the stored scene (blank text clears the field); `null` while the duration is not a whole number of seconds. */
export function sceneChanges(initial: SceneEditValues, now: SceneEditValues): SceneEditChanges | null {
  const out: SceneEditChanges = {};
  if (now.slugline !== initial.slugline) out.slugline = now.slugline.trim() === '' ? null : now.slugline;
  if (now.summary !== initial.summary) out.summary = now.summary.trim() === '' ? null : now.summary;
  if (now.duration.trim() !== initial.duration.trim()) {
    const t = now.duration.trim();
    if (t === '') out.estDurationSec = null;
    else if (/^\d+$/.test(t)) out.estDurationSec = Number(t);
    else return null;
  }
  return out;
}

/** Save: one `scene.update` with the changed fields; nothing changed sends nothing. Rejects with the refusal or a duration message. */
export async function saveSceneEdit(initial: SceneEditValues, now: SceneEditValues, send: (changes: SceneEditChanges) => Promise<unknown>): Promise<void> {
  const changes = sceneChanges(initial, now);
  if (changes === null) throw new Error('Duration must be a whole number of seconds.');
  if (Object.keys(changes).length > 0) await send(changes);
}

export interface SceneEditFormProps {
  initial: SceneEditValues;
  /** Sends one `scene.update` with the changed fields; rejects with the engine's refusal. Not called when nothing changed. */
  onSave(changes: SceneEditChanges): Promise<unknown>;
  onCancel(): void;
}

export function SceneEditForm({ initial, onSave, onCancel }: SceneEditFormProps) {
  const [values, setValues] = useState<SceneEditValues>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof SceneEditValues, v: string): void => setValues((p) => ({ ...p, [k]: v }));
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await saveSceneEdit(initial, values, onSave);
      onCancel();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className={error === null ? 'k-section' : 'k-section k-field--error'}
      aria-label="Edit scene"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="k-field">
        <label className="k-field__label" htmlFor="scene-edit-slugline">Slugline</label>
        <input id="scene-edit-slugline" className="k-input" value={values.slugline} onChange={(e) => set('slugline', e.target.value)} />
      </div>
      <div className="k-field">
        <label className="k-field__label" htmlFor="scene-edit-summary">Summary</label>
        <div className="k-input k-input--area">
          <textarea id="scene-edit-summary" rows={3} value={values.summary} onChange={(e) => set('summary', e.target.value)} />
        </div>
      </div>
      <div className="k-field">
        <label className="k-field__label" htmlFor="scene-edit-duration">Estimated duration (seconds)</label>
        <input id="scene-edit-duration" className="k-input" inputMode="numeric" value={values.duration} onChange={(e) => set('duration', e.target.value)} />
      </div>
      {error === null ? null : (
        <div className="k-field__help" role="alert">
          {error}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="k-btn k-btn--primary k-btn--sm" disabled={busy}>
          Save
        </button>
      </div>
    </form>
  );
}
