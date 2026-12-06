// The Bible tab of the scene panel (V6-T05, A-V6-T05-1): the scene's facts every shot repeats. Empty: Write with Claude
// (`scene.writeBible`) or Write by hand; with a bible: one `k-prop` per field and Edit → form → Save (`scene.setBible`).
import { useState } from 'react';
import { SceneBibleSchema, type SceneBible } from '@kine/schema';
import { getKine } from '../kine';
import { Button, TextField, ToggleButton, ToggleButtonGroup } from '../ui/kit';
import styles from './SceneSections.module.css';

export interface BibleCharacter {
  subjectId: string;
  name: string;
}

export interface BibleDraft {
  place: string;
  time: string;
  weather: string;
  light: string;
  present: SceneBible['present'];
  carriesOver: string[];
}

export const emptyBibleDraft = (): BibleDraft => ({ place: '', time: '', weather: '', light: '', present: [], carriesOver: [] });
export const draftFromBible = (b: SceneBible): BibleDraft => ({ ...b, present: [...b.present], carriesOver: [...b.carriesOver] });

/** The draft as a bible: empty Carries over rows are dropped; null when the schema refuses it (no command is sent then). */
export function bibleFromDraft(d: BibleDraft): { bible: SceneBible } | { error: string } {
  const r = SceneBibleSchema.safeParse({ ...d, carriesOver: d.carriesOver.filter((c) => c.trim() !== '') });
  return r.success ? { bible: r.data } : { error: 'Fill in Place, Time, Weather and Light (up to 200 characters each).' };
}

/** Toggles a scene character in Present; entries that are not scene characters stay. */
export function togglePresent(present: BibleDraft['present'], c: BibleCharacter): BibleDraft['present'] {
  return present.some((p) => p.subjectId === c.subjectId) ? present.filter((p) => p.subjectId !== c.subjectId) : [...present, { subjectId: c.subjectId, name: c.name }];
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : typeof e === 'object' && e !== null && 'message' in e ? String((e as { message: unknown }).message) : String(e));

type Send = (type: 'scene.writeBible' | 'scene.setBible', payload: Record<string, unknown>) => Promise<unknown>;

/** Write with Claude: one `scene.writeBible {sceneId}`; the returned bible, or the engine's message. */
export async function writeBibleFlow(sceneId: string, send: Send): Promise<{ bible: SceneBible } | { error: string }> {
  try {
    const r = (await send('scene.writeBible', { sceneId })) as { bible: SceneBible };
    return { bible: r.bible };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

/** Save: sends `scene.setBible` only with a schema-valid bible; `done` runs after it succeeded (refetch of `scene.detail`). */
export async function saveBibleFlow(sceneId: string, draft: BibleDraft, send: Send, done: () => void): Promise<{ bible: SceneBible } | { error: string }> {
  const v = bibleFromDraft(draft);
  if ('error' in v) return v;
  try {
    await send('scene.setBible', { sceneId, bible: v.bible });
    done();
    return v;
  } catch (e) {
    return { error: messageOf(e) };
  }
}

const FIELDS = [
  ['place', 'Place'],
  ['time', 'Time'],
  ['weather', 'Weather'],
  ['light', 'Light'],
] as const;

export function BibleView({ bible }: { bible: SceneBible }) {
  return (
    <div className="k-section" data-scene="bible">
      <div className="k-overline">Scene bible</div>
      {FIELDS.map(([k, label]) => (
        <div key={k} className="k-prop">
          <span className="k-prop__label">{label}</span>
          <span className="k-prop__value">{bible[k]}</span>
        </div>
      ))}
      <div className="k-prop">
        <span className="k-prop__label">Present</span>
        <span className="k-prop__value">{bible.present.map((p) => p.name).join(', ')}</span>
      </div>
      <div className="k-prop">
        <span className="k-prop__label">Carries over</span>
        <span className="k-prop__value">{bible.carriesOver.join('; ')}</span>
      </div>
    </div>
  );
}

export function BibleForm({
  draft,
  characters,
  error,
  busy,
  onChange,
  onSave,
  onCancel,
}: {
  draft: BibleDraft;
  characters: readonly BibleCharacter[];
  error: string | null;
  busy: boolean;
  onChange(d: BibleDraft): void;
  onSave(): void;
  onCancel(): void;
}) {
  return (
    <div className="k-section" data-scene="bible-form">
      <div className="k-overline">Scene bible</div>
      {FIELDS.map(([k, label]) => (
        <TextField key={k} label={label} value={draft[k]} onChange={(v) => onChange({ ...draft, [k]: v })} />
      ))}
      <div className="k-field">
        <span className="k-field__label" id="bible-present-label">Present</span>
        <ToggleButtonGroup
          aria-label="Present in this scene"
          selectionMode="multiple"
          className={styles.present}
          selectedKeys={new Set(draft.present.flatMap((p) => (p.subjectId === null ? [] : [p.subjectId])))}
          onSelectionChange={(keys) => {
            let present = draft.present;
            for (const c of characters) if (keys.has(c.subjectId) !== present.some((p) => p.subjectId === c.subjectId)) present = togglePresent(present, c);
            onChange({ ...draft, present });
          }}
        >
          {characters.map((c) => (
            <ToggleButton key={c.subjectId} id={c.subjectId} variant="secondary">
              {c.name}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </div>
      <div className="k-field">
        <span className="k-field__label">Carries over</span>
        {draft.carriesOver.map((row, i) => (
          <div key={i} className={styles.row}>
            <TextField
              aria-label={`Carries over ${i + 1}`}
              className={styles.grow}
              value={row}
              onChange={(v) => onChange({ ...draft, carriesOver: draft.carriesOver.map((r, j) => (j === i ? v : r)) })}
            />
            <Button variant="secondary" size="sm" onPress={() => onChange({ ...draft, carriesOver: draft.carriesOver.filter((_, j) => j !== i) })}>
              Remove
            </Button>
          </div>
        ))}
        <div>
          <Button variant="secondary" size="sm" onPress={() => onChange({ ...draft, carriesOver: [...draft.carriesOver, ''] })}>
            Add
          </Button>
        </div>
      </div>
      {error === null ? null : (
        <div className="k-field k-field--error">
          <span className="k-field__help" role="alert">
            {error}
          </span>
        </div>
      )}
      <div className={styles.actions}>
        <Button variant="primary" isDisabled={busy} onPress={onSave}>
          Save
        </Button>
        <Button variant="secondary" onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function BibleTab({ sceneId, projectId, bible, characters, onChanged }: { sceneId: string; projectId: string; bible: SceneBible | null; characters: readonly BibleCharacter[]; onChanged(): void }) {
  const [shown, setShown] = useState<SceneBible | null>(null);
  const [draft, setDraft] = useState<BibleDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = shown ?? bible;
  const send: Send = (type, payload) => getKine().command(type, payload as never, `project:${projectId}`);
  const write = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await writeBibleFlow(sceneId, send);
    setBusy(false);
    if ('error' in r) setError(r.error);
    else {
      setShown(r.bible);
      onChanged();
    }
  };
  const save = async (): Promise<void> => {
    if (busy || draft === null) return;
    setBusy(true);
    const r = await saveBibleFlow(sceneId, draft, send, onChanged);
    setBusy(false);
    if ('error' in r) return setError(r.error);
    setShown(r.bible);
    setError(null);
    setDraft(null);
  };
  if (draft !== null) {
    return <BibleForm draft={draft} characters={characters} error={error} busy={busy} onChange={setDraft} onSave={() => void save()} onCancel={() => { setDraft(null); setError(null); }} />;
  }
  if (current === null) {
    return (
      <div className="k-section" data-scene="bible-empty">
        <div className="k-overline">Scene bible</div>
        <div className="k-node__sub" style={{ whiteSpace: 'normal' }}>No scene bible yet.</div>
        <div className={styles.actions}>
          <Button variant="primary" isDisabled={busy} aria-busy={busy} onPress={() => void write()}>
            {busy ? 'Writing…' : 'Write with Claude'}
          </Button>
          <Button variant="secondary" isDisabled={busy} onPress={() => setDraft(emptyBibleDraft())}>
            Write by hand
          </Button>
        </div>
        {error === null ? null : (
          <div className="k-field k-field--error">
            <span className="k-field__help" role="alert">{error}</span>
          </div>
        )}
      </div>
    );
  }
  return (
    <>
      <BibleView bible={current} />
      <div className="k-section">
        <div>
          <Button variant="secondary" onPress={() => setDraft(draftFromBible(current))}>
            Edit
          </Button>
        </div>
      </div>
    </>
  );
}
