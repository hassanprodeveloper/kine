// The Sound tab of the scene panel (V12-T07, A-V12-T07-1): the scene's sound plan as a table, Write with Claude
// (`scene.writeSoundPlan`) or by hand (`scene.setSoundPlan`), and the advisory sound and pacing notes. Nothing here generates audio.
import { useEffect, useState } from 'react';
import { MUSIC_STATES, SoundPlanSchema, TRANSITION_KINDS, type SoundPlan } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';

export interface CutRef {
  shotId: string;
  shotNo: number;
  ord: number;
  action: string;
}
export interface SoundFinding {
  sceneId: string | null;
  message: string;
}

type Music = SoundPlan['music']['state'];
type Kind = SoundPlan['transitions'][number]['kind'];
export interface SoundDraft {
  ambience: string;
  foley: string[];
  musicState: Music;
  musicNote: string;
  entries: { shotId: string; cutOrd: number; sound: string }[];
  silences: { shotId: string; cutOrd: number; durationSec: string; reason: string }[];
  transitions: { kind: Kind; fromShotId: string; toShotId: string; leadSec: string }[];
  isTurn: boolean;
}

export const MUSIC_LABELS: Record<Music, string> = { none: 'None', enter: 'Enters', hold: 'Holds', swell: 'Swells', exit: 'Exits' };
export const KIND_LABELS: Record<Kind, string> = { j_cut: 'J-cut', l_cut: 'L-cut' };
export const NO_SOUND = 'No sound yet';

export const emptySoundDraft = (): SoundDraft => ({ ambience: '', foley: [], musicState: 'none', musicNote: '', entries: [], silences: [], transitions: [], isTurn: false });
export const draftFromSoundPlan = (p: SoundPlan): SoundDraft => ({
  ambience: p.ambience,
  foley: [...p.foley],
  musicState: p.music.state,
  musicNote: p.music.note,
  entries: p.entries.map((e) => ({ ...e })),
  silences: p.silences.map((s) => ({ shotId: s.shotId, cutOrd: s.cutOrd, durationSec: String(s.durationSec), reason: s.reason })),
  transitions: p.transitions.map((t) => ({ kind: t.kind, fromShotId: t.fromShotId, toShotId: t.toShotId, leadSec: String(t.leadSec) })),
  isTurn: p.isTurn,
});

/** The draft as a plan; an error line (nothing sent) when the schema refuses it. */
export function soundPlanFromDraft(d: SoundDraft): { plan: SoundPlan } | { error: string } {
  const r = SoundPlanSchema.safeParse({
    ambience: d.ambience,
    foley: d.foley.filter((f) => f.trim() !== ''),
    music: { state: d.musicState, note: d.musicNote },
    entries: d.entries,
    silences: d.silences.map((s) => ({ ...s, durationSec: Number(s.durationSec) })),
    transitions: d.transitions.map((t) => ({ ...t, leadSec: Number(t.leadSec) })),
    isTurn: d.isTurn,
  });
  return r.success ? { plan: r.data } : { error: 'Fill in the ambience, every sound, and a valid length for each silence and J/L cut.' };
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : typeof e === 'object' && e !== null && 'message' in e ? String((e as { message: unknown }).message) : String(e));

export type SoundSend = (type: 'scene.writeSoundPlan' | 'scene.setSoundPlan', payload: Record<string, unknown>) => Promise<unknown>;

/** One command, then `done` (refetch); an engine refusal comes back as its message. */
export async function soundCommand(type: Parameters<SoundSend>[0], payload: Record<string, unknown>, send: SoundSend, done: () => void): Promise<{ ok: true } | { error: string }> {
  try {
    await send(type, payload);
    done();
    return { ok: true };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

/** Save: sends `scene.setSoundPlan` only with a schema-valid plan. */
export async function saveSoundFlow(sceneId: string, draft: SoundDraft, send: SoundSend, done: () => void): Promise<{ ok: true } | { error: string }> {
  const v = soundPlanFromDraft(draft);
  if ('error' in v) return v;
  return soundCommand('scene.setSoundPlan', { sceneId, plan: v.plan }, send, done);
}

/** Findings for this scene (or for none), as one line each. */
export const sceneFindings = (sound: readonly SoundFinding[], pacing: readonly SoundFinding[], sceneId: string): string[] => [
  ...sound.filter((f) => f.sceneId === sceneId || f.sceneId === null).map((f) => f.message),
  ...pacing.map((f) => f.message),
];

/** The scene's cuts in film order, "Shot n" counting from 1 by the shot's order. */
export function useSceneCuts(projectId: string, sceneId: string, version: number): CutRef[] {
  const shots = useKine((s) => s.entities['shots']) as Record<string, { scene_id?: string; order_key?: string }> | undefined;
  const ordered = Object.entries(shots ?? {})
    .filter(([, h]) => h.scene_id === sceneId)
    .sort((a, b) => (a[1].order_key ?? '').localeCompare(b[1].order_key ?? ''))
    .map(([id]) => id);
  const key = ordered.join(',');
  const [cuts, setCuts] = useState<CutRef[]>([]);
  useEffect(() => {
    let cancelled = false;
    Promise.all(ordered.map((id) => getKine().query('shot.cuts', { shotId: id }, `project:${projectId}`)))
      .then((rs) => {
        if (cancelled) return;
        setCuts(rs.flatMap((r, i) => r.cuts.map((c) => ({ shotId: ordered[i]!, shotNo: i + 1, ord: c.ord, action: c.action }))));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, key, version]);
  return cuts;
}

/** `director.sound` and `director.pacing` findings for this scene, refetched when `version` changes; empty on failure. */
export function useSoundNotes(projectId: string, sceneId: string, version: number): string[] {
  const [notes, setNotes] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    const scope = `project:${projectId}` as const;
    Promise.all([getKine().query('director.sound', {}, scope), getKine().query('director.pacing', { sceneId }, scope)])
      .then(([s, p]) => {
        if (!cancelled) setNotes(sceneFindings(s.findings, p.findings, sceneId));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, sceneId, version]);
  return notes;
}

const cutLabel = (cuts: readonly CutRef[], shotId: string, ord: number): string => {
  const c = cuts.find((x) => x.shotId === shotId && x.ord === ord);
  return c === undefined ? `Cut ${ord}` : `Shot ${c.shotNo} · Cut ${c.ord}`;
};
const shotLabel = (cuts: readonly CutRef[], shotId: string): string => {
  const c = cuts.find((x) => x.shotId === shotId);
  return c === undefined ? 'Shot' : `Shot ${c.shotNo}`;
};
const shotIds = (cuts: readonly CutRef[]): string[] => [...new Set(cuts.map((c) => c.shotId))];

export function SoundView({ plan, cuts }: { plan: SoundPlan; cuts: readonly CutRef[] }) {
  const prop = (label: string, value: string) => (
    <div className="k-prop">
      <span className="k-prop__label">{label}</span>
      <span className="k-prop__value">{value}</span>
    </div>
  );
  return (
    <div className="k-section" data-scene="sound">
      <div className="k-overline">Sound</div>
      {prop('Ambience', plan.ambience)}
      {plan.foley.length === 0 ? null : prop('Foley', plan.foley.join(', '))}
      {prop('Music', plan.music.note === '' ? MUSIC_LABELS[plan.music.state] : `${MUSIC_LABELS[plan.music.state]} · ${plan.music.note}`)}
      {plan.isTurn ? prop('Turn', 'This scene is the turn') : null}
      <div className="k-overline">Sounds</div>
      {cuts.map((c) => {
        const e = plan.entries.find((x) => x.shotId === c.shotId && x.cutOrd === c.ord);
        return (
          <div key={`${c.shotId}:${c.ord}`} className="k-prop" data-testid="sound-row">
            <span className="k-prop__label">Shot {c.shotNo} · Cut {c.ord}</span>
            <span className="k-prop__value">
              {c.action} <span className="k-mini">{e === undefined ? NO_SOUND : e.sound}</span>
            </span>
          </div>
        );
      })}
      {plan.silences.length === 0 ? null : <div className="k-overline">Silences</div>}
      {plan.silences.map((s, i) => (
        <div key={i} className="k-node__sub" style={{ whiteSpace: 'normal' }}>
          {cutLabel(cuts, s.shotId, s.cutOrd)} · {s.durationSec} s{s.reason === '' ? '' : ` · ${s.reason}`}
        </div>
      ))}
      {plan.transitions.length === 0 ? null : <div className="k-overline">J/L cuts</div>}
      {plan.transitions.map((t, i) => (
        <div key={i} className="k-node__sub" style={{ whiteSpace: 'normal' }}>
          {KIND_LABELS[t.kind]} · {shotLabel(cuts, t.fromShotId)} to {shotLabel(cuts, t.toShotId)} · {t.leadSec} s
        </div>
      ))}
    </div>
  );
}

const Btn = ({ label, onClick }: { label: string; onClick(): void }) => (
  <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={onClick}>{label}</button>
);

export function SoundForm({ draft, cuts, error, busy, onChange, onSave, onCancel }: { draft: SoundDraft; cuts: readonly CutRef[]; error: string | null; busy: boolean; onChange(d: SoundDraft): void; onSave(): void; onCancel(): void }) {
  const ids = shotIds(cuts);
  const first = cuts[0];
  const cutValue = (shotId: string, ord: number): string => `${shotId}|${ord}`;
  const parseCut = (v: string): { shotId: string; cutOrd: number } => {
    const [shotId = '', ord = '1'] = v.split('|');
    return { shotId, cutOrd: Number(ord) };
  };
  const cutSel = (label: string, shotId: string, ord: number, set: (v: { shotId: string; cutOrd: number }) => void) => (
    <span className="k-sel">
      <select aria-label={label} value={cutValue(shotId, ord)} onChange={(e) => set(parseCut(e.target.value))}>
        {cuts.map((c) => (
          <option key={`${c.shotId}:${c.ord}`} value={cutValue(c.shotId, c.ord)}>Shot {c.shotNo} · Cut {c.ord}</option>
        ))}
      </select>
    </span>
  );
  const shotSel = (label: string, value: string, set: (v: string) => void) => (
    <span className="k-sel">
      <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
        {ids.map((id) => (
          <option key={id} value={id}>{shotLabel(cuts, id)}</option>
        ))}
      </select>
    </span>
  );
  const upd = <K extends 'entries' | 'silences' | 'transitions'>(k: K, i: number, patch: Partial<SoundDraft[K][number]>): void =>
    onChange({ ...draft, [k]: draft[k].map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const del = (k: 'foley' | 'entries' | 'silences' | 'transitions', i: number): void => onChange({ ...draft, [k]: (draft[k] as unknown[]).filter((_, j) => j !== i) });
  return (
    <div className="k-section" data-scene="sound-form">
      <div className="k-overline">Sound</div>
      <label className="k-field">
        <span className="k-field__label">Ambience</span>
        <span className="k-input"><input value={draft.ambience} onChange={(e) => onChange({ ...draft, ambience: e.target.value })} /></span>
      </label>
      <div className="k-overline">Foley</div>
      {draft.foley.map((f, i) => (
        <div key={i} className="k-field" data-testid="sound-foley-row">
          <span className="k-input"><input aria-label={`Foley ${i + 1}`} value={f} onChange={(e) => onChange({ ...draft, foley: draft.foley.map((x, j) => (j === i ? e.target.value : x)) })} /></span>
          <Btn label="Remove" onClick={() => del('foley', i)} />
        </div>
      ))}
      <div><Btn label="Add" onClick={() => onChange({ ...draft, foley: [...draft.foley, ''] })} /></div>
      <label className="k-field">
        <span className="k-field__label">Music</span>
        <span className="k-sel">
          <select aria-label="Music state" value={draft.musicState} onChange={(e) => onChange({ ...draft, musicState: e.target.value as Music })}>
            {MUSIC_STATES.map((m) => (
              <option key={m} value={m}>{MUSIC_LABELS[m]}</option>
            ))}
          </select>
        </span>
        <span className="k-input"><input aria-label="Music note" placeholder="Note" value={draft.musicNote} onChange={(e) => onChange({ ...draft, musicNote: e.target.value })} /></span>
      </label>
      <label className="k-check">
        <input type="checkbox" checked={draft.isTurn} onChange={(e) => onChange({ ...draft, isTurn: e.target.checked })} />
        <span>This scene is the turn</span>
      </label>
      <div className="k-overline">Sounds</div>
      {draft.entries.map((e, i) => (
        <div key={i} className="k-field" data-testid="sound-entry-row">
          {cutSel(`Sound cut ${i + 1}`, e.shotId, e.cutOrd, (v) => upd('entries', i, v))}
          <span className="k-input"><input aria-label={`Sound ${i + 1}`} placeholder="Sound" value={e.sound} onChange={(ev) => upd('entries', i, { sound: ev.target.value })} /></span>
          <Btn label="Remove" onClick={() => del('entries', i)} />
        </div>
      ))}
      <div>{first === undefined ? null : <Btn label="Add" onClick={() => onChange({ ...draft, entries: [...draft.entries, { shotId: first.shotId, cutOrd: first.ord, sound: '' }] })} />}</div>
      <div className="k-overline">Silences</div>
      {draft.silences.map((s, i) => (
        <div key={i} className="k-field" data-testid="sound-silence-row">
          {cutSel(`Silence cut ${i + 1}`, s.shotId, s.cutOrd, (v) => upd('silences', i, v))}
          <span className="k-input"><input aria-label={`Silence seconds ${i + 1}`} placeholder="Seconds" value={s.durationSec} onChange={(e) => upd('silences', i, { durationSec: e.target.value })} /></span>
          <span className="k-input"><input aria-label={`Silence reason ${i + 1}`} placeholder="Reason" value={s.reason} onChange={(e) => upd('silences', i, { reason: e.target.value })} /></span>
          <Btn label="Remove" onClick={() => del('silences', i)} />
        </div>
      ))}
      <div>{first === undefined ? null : <Btn label="Add" onClick={() => onChange({ ...draft, silences: [...draft.silences, { shotId: first.shotId, cutOrd: first.ord, durationSec: '1', reason: '' }] })} />}</div>
      <div className="k-overline">J/L cuts</div>
      {draft.transitions.map((t, i) => (
        <div key={i} className="k-field" data-testid="sound-transition-row">
          <span className="k-sel">
            <select aria-label={`Kind ${i + 1}`} value={t.kind} onChange={(e) => upd('transitions', i, { kind: e.target.value as Kind })}>
              {TRANSITION_KINDS.map((k) => (
                <option key={k} value={k}>{KIND_LABELS[k]}</option>
              ))}
            </select>
          </span>
          {shotSel(`From shot ${i + 1}`, t.fromShotId, (v) => upd('transitions', i, { fromShotId: v }))}
          {shotSel(`To shot ${i + 1}`, t.toShotId, (v) => upd('transitions', i, { toShotId: v }))}
          <span className="k-input"><input aria-label={`Seconds ${i + 1}`} placeholder="Seconds" value={t.leadSec} onChange={(e) => upd('transitions', i, { leadSec: e.target.value })} /></span>
          <Btn label="Remove" onClick={() => del('transitions', i)} />
        </div>
      ))}
      <div>{first === undefined ? null : <Btn label="Add" onClick={() => onChange({ ...draft, transitions: [...draft.transitions, { kind: 'j_cut', fromShotId: first.shotId, toShotId: ids[1] ?? first.shotId, leadSec: '1' }] })} />}</div>
      {error === null ? null : (
        <div className="k-field k-field--error">
          <span className="k-field__help" role="alert">{error}</span>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="k-btn k-btn--primary" disabled={busy} onClick={onSave}>Save</button>
        <button type="button" className="k-btn k-btn--secondary" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

export function SoundNotes({ notes }: { notes: readonly string[] }) {
  if (notes.length === 0) return null;
  return (
    <div className="k-section" data-scene="sound-notes">
      <div className="k-overline">Notes</div>
      {notes.map((n, i) => (
        <div key={i} className="k-node__sub" style={{ whiteSpace: 'normal' }}>{n}</div>
      ))}
    </div>
  );
}

export function SoundTab({ sceneId, projectId, soundPlan, onChanged }: { sceneId: string; projectId: string; soundPlan: SoundPlan | null; onChanged(): void }) {
  const [draft, setDraft] = useState<SoundDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const cuts = useSceneCuts(projectId, sceneId, version);
  const notes = useSoundNotes(projectId, sceneId, version);
  const send: SoundSend = (type, payload) => getKine().command(type, payload as never, `project:${projectId}`);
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
  const errorLine = error === null ? null : (
    <div className="k-field k-field--error">
      <span className="k-field__help" role="alert">{error}</span>
    </div>
  );
  if (draft !== null) {
    return <SoundForm draft={draft} cuts={cuts} error={error} busy={busy} onChange={setDraft} onCancel={() => { setDraft(null); setError(null); }} onSave={() => void run(() => saveSoundFlow(sceneId, draft, send, done), () => setDraft(null))} />;
  }
  if (soundPlan === null) {
    return (
      <>
        <div className="k-section" data-scene="sound-empty">
          <div className="k-overline">Sound</div>
          <div className="k-node__sub" style={{ whiteSpace: 'normal' }}>No sound plan yet.</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="k-btn k-btn--primary" disabled={busy} aria-busy={busy} onClick={() => void run(() => soundCommand('scene.writeSoundPlan', { sceneId }, send, done))}>
              {busy ? 'Writing…' : 'Write with Claude'}
            </button>
            <button type="button" className="k-btn k-btn--secondary" disabled={busy} onClick={() => setDraft(emptySoundDraft())}>Write by hand</button>
          </div>
          {errorLine}
        </div>
        <SoundNotes notes={notes} />
      </>
    );
  }
  return (
    <>
      <SoundView plan={soundPlan} cuts={cuts} />
      <div className="k-section">
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="k-btn k-btn--secondary" disabled={busy} onClick={() => setDraft(draftFromSoundPlan(soundPlan))}>Edit</button>
        </div>
        {errorLine}
      </div>
      <SoundNotes notes={notes} />
    </>
  );
}
