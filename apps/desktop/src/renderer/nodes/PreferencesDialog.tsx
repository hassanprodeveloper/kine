// The Film node's Preferences dialog (V3-T11, DL-111 (3)–(6), A-V3-T11-1): Video type, "What the director needs" with each value's
// source, and the benchmark note. Save sends only touched fields. The load/save steps are plain functions over the bridge client.
import { useEffect, useState } from 'react';
import { VIDEO_TYPES, type QueryMap, type VideoType } from '@kine/schema';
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

export const errorText = (err: unknown): string => (err instanceof Error && err.message !== '' ? err.message : 'The preferences could not be saved');

export function PreferencesDialog({ onClose, client }: { onClose(): void; client?: PrefsClient }) {
  const kine = client ?? (getKine() as unknown as PrefsClient);
  const projectId = useKine((s) => s.ui.projectId);
  const stream = `project:${projectId ?? ''}`;
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [touched, setTouched] = useState<Record<string, unknown>>({});
  const [custom, setCustom] = useState<CustomRow[] | null>(null);
  const [bench, setBench] = useState<{ learn: string; avoid: string } | null>(null);
  const [pendingType, setPendingType] = useState<VideoType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    kine.query('project.preferences', {}, stream).then(setPrefs, (e: unknown) => setError(errorText(e)));
  }, [kine, stream]);
  const run = (work: () => Promise<void>): void => {
    setBusy(true);
    setError(null);
    work().then(
      () => setBusy(false),
      (e: unknown) => {
        setBusy(false);
        setError(errorText(e));
      },
    );
  };
  if (prefs === null) {
    return (
      <Dialog title="Preferences" onClose={onClose} width={560}>
        {error === null ? <p className="k-dialog__text">Loading…</p> : <span className="k-field__help" role="alert">{error}</span>}
      </Dialog>
    );
  }
  const { inputs, sources } = inputsOf(prefs);
  const rows = custom ?? customRowsOf(prefs);
  const benchVal = bench ?? { learn: prefs.benchmark?.learn ?? '', avoid: prefs.benchmark?.avoid ?? '' };
  if (pendingType !== null) {
    return (
      <Dialog title="Change the video type?" onClose={() => setPendingType(null)} width={460}>
        <p className="k-dialog__text">Change the video type? Director plans made so far will be marked for review. Nothing is redone.</p>
        {error === null ? null : <span className="k-field__help" role="alert">{error}</span>}
        <div className="k-dialog__actions">
          <button type="button" className="k-btn k-btn--ghost" onClick={() => setPendingType(null)}>
            Cancel
          </button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                setPrefs(await changeType(kine, pendingType, stream));
                setPendingType(null);
              })
            }
          >
            Change
          </Button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title="Preferences" onClose={onClose} width={560}>
      <div className="k-field">
        <label className="k-field__label" htmlFor="pref-video-type">
          Video type
        </label>
        <select id="pref-video-type" className="k-sel" value={prefs.videoType} onChange={(e) => e.target.value !== prefs.videoType && setPendingType(e.target.value as VideoType)}>
          {VIDEO_TYPES.map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
        </select>
      </div>
      <PreferenceFields inputs={inputs} sources={sources} touched={touched} onTouch={(k, v) => setTouched((t) => ({ ...t, [k]: v }))} custom={rows} onCustom={setCustom} />
      <div className="k-section" data-section="benchmark">
        <span className="k-field__label">Benchmark</span>
        <div className="k-field">
          <label className="k-field__label" htmlFor="pref-bench-learn">
            What to learn from references
          </label>
          <TextArea id="pref-bench-learn" value={benchVal.learn} onChange={(e) => setBench({ ...benchVal, learn: e.target.value })} />
        </div>
        <div className="k-field">
          <label className="k-field__label" htmlFor="pref-bench-avoid">
            What not to take
          </label>
          <TextArea id="pref-bench-avoid" value={benchVal.avoid} onChange={(e) => setBench({ ...benchVal, avoid: e.target.value })} />
        </div>
      </div>
      {error === null ? null : <span className="k-field__help" role="alert">{error}</span>}
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--ghost" onClick={onClose}>
          Cancel
        </button>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await saveEdits(kine, inputs, { touched, custom, benchmark: bench });
              onClose();
            })
          }
        >
          Save
        </Button>
      </div>
    </Dialog>
  );
}
