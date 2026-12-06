// The "Cuts" section of the shot card inspector (V7-T07, DL-105 (2), A-V7-T07-1): reads `shot.cuts`, edits the whole list and
// sends `shot.setCuts`. Cuts always tile 0 … total; Add, Remove and Length keep them tiled (`shot-cuts.ts`).
import { useEffect, useState } from 'react';
import { cutsTilingProblem, SHOT_SIZES, type ShotCut } from '@kine/schema';
import { getKine } from '../kine';
import { Button, NumberField, Select, SelectItem, TextArea, TextField } from '../ui/kit';
import { useKine } from '../store';
import { InspectorSection } from './design/Inspector';
import { MIN_CUT_SEC, removeCut, resizeCut, splitLast, totalSec } from './shot-cuts';

type Send = (name: 'shot.setCuts', payload: { shotId: string; cuts: ShotCut[] }) => Promise<unknown>;

const fmt = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);
const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Save: the tiling check first (its message is shown), then `shot.setCuts` with the whole list, then `done` (refetch). */
export async function saveCutsFlow(shotId: string, cuts: ShotCut[], send: Send, done: () => void): Promise<{ error: string } | { ok: true }> {
  const problem = cutsTilingProblem(cuts);
  if (problem !== null) return { error: problem };
  try {
    await send('shot.setCuts', { shotId, cuts });
  } catch (err) {
    return { error: message(err) };
  }
  done();
  return { ok: true };
}

export function ShotCutsView({ cuts, onEdit }: { cuts: readonly ShotCut[]; onEdit?: () => void }) {
  return (
    <InspectorSection title="Cuts">
      {cuts.map((c) => (
        <div key={c.ord} className="k-node__sub" style={{ whiteSpace: 'normal' }} data-scene="cut-row">
          {fmt(c.startSec)}–{fmt(c.endSec)}s {c.framing === null ? null : <span className="k-mini">{c.framing}</span>} {c.action}
        </div>
      ))}
      <div className="k-node__sub">Total {fmt(totalSec(cuts))}s</div>
      <div>
        <Button variant="secondary" size="sm" onPress={() => onEdit?.()}>
          Edit
        </Button>
      </div>
    </InspectorSection>
  );
}

const NONE = '__none';
const text = (v: string): string | null => (v === '' ? null : v);

export function ShotCutsForm({ draft, error, busy, onChange, onSave, onCancel }: { draft: readonly ShotCut[]; error: string | null; busy: boolean; onChange(c: ShotCut[]): void; onSave(): void; onCancel(): void }) {
  const patch = (i: number, p: Partial<ShotCut>): void => onChange(draft.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const last = draft.length - 1;
  return (
    <InspectorSection title="Cuts">
      {draft.map((c, i) => (
        <div key={c.ord} className="k-section" data-scene="cut-form-row">
          <div className="k-node__sub">
            Cut {c.ord} · {fmt(c.startSec)}–{fmt(c.endSec)}s
          </div>
          <NumberField label="Length (s)" aria-label={`Length ${c.ord}`} minValue={MIN_CUT_SEC} step={0.5} value={c.endSec - c.startSec} onChange={(n) => { if (Number.isFinite(n)) onChange(resizeCut(draft, i, n)); }} />
          <Select
            label="Framing"
            aria-label={`Framing ${c.ord}`}
            selectedKey={c.framing ?? NONE}
            onSelectionChange={(k) => patch(i, { framing: k === NONE ? null : (k as ShotCut['framing']) })}
          >
            <SelectItem id={NONE}>—</SelectItem>
            {SHOT_SIZES.map((sz) => (
              <SelectItem key={sz} id={sz}>
                {sz}
              </SelectItem>
            ))}
          </Select>
          <TextField label="Angle" aria-label={`Angle ${c.ord}`} value={c.angle ?? ''} onChange={(v) => patch(i, { angle: text(v) })} />
          <TextField label="Move" aria-label={`Move ${c.ord}`} value={c.move ?? ''} onChange={(v) => patch(i, { move: text(v) })} />
          <TextArea label="Action" aria-label={`Action ${c.ord}`} value={c.action} onChange={(v) => patch(i, { action: v })} />
          <TextField label="Dialogue" aria-label={`Dialogue ${c.ord}`} value={c.dialogue ?? ''} onChange={(v) => patch(i, { dialogue: text(v) })} />
          {draft.length > 1 && (
            <div>
              <Button variant="secondary" size="sm" onPress={() => onChange(removeCut(draft, i))}>
                Remove
              </Button>
            </div>
          )}
        </div>
      ))}
      <NumberField label={`Total ${fmt(totalSec(draft))}s`} aria-label="Total" minValue={MIN_CUT_SEC} step={0.5} value={totalSec(draft)} onChange={(n) => { if (Number.isFinite(n)) onChange(resizeCut(draft, last, n - (draft[last]?.startSec ?? 0))); }} />
      {error === null ? null : (
        <div className="k-field k-field--error">
          <span className="k-field__help" role="alert">
            {error}
          </span>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <Button variant="secondary" size="sm" isDisabled={busy} onPress={() => onChange(splitLast(draft))}>
          Add cut
        </Button>
        <Button variant="primary" size="sm" isDisabled={busy} onPress={onSave}>
          Save
        </Button>
        <Button variant="secondary" size="sm" isDisabled={busy} onPress={onCancel}>
          Cancel
        </Button>
      </div>
    </InspectorSection>
  );
}

export function ShotCutsLive({ shotId }: { shotId: string }) {
  const projectId = useKine((s) => s.ui.projectId);
  const [cuts, setCuts] = useState<ShotCut[] | null>(null);
  const [draft, setDraft] = useState<ShotCut[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (projectId === null) return;
    let cancelled = false;
    getKine()
      .query('shot.cuts', { shotId }, `project:${projectId}`)
      .then((r) => {
        if (!cancelled) setCuts(r.cuts);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, shotId, version]);
  if (cuts === null) return null;
  if (draft === null) return <ShotCutsView cuts={cuts} onEdit={() => { setError(null); setDraft(cuts.map((c) => ({ ...c }))); }} />;
  const save = async (): Promise<void> => {
    if (projectId === null) return;
    setBusy(true);
    const send: Send = (name, payload) => getKine().command(name, payload, `project:${projectId}`);
    const r = await saveCutsFlow(shotId, draft, send, () => setVersion((v) => v + 1));
    setBusy(false);
    if ('error' in r) setError(r.error);
    else {
      setError(null);
      setDraft(null);
    }
  };
  return <ShotCutsForm draft={draft} error={error} busy={busy} onChange={setDraft} onSave={() => void save()} onCancel={() => { setDraft(null); setError(null); }} />;
}
