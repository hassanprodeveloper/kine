// The per-shot look picker of the shot card inspector (V17-T16, C-07, A-V17-T16-1): one row per subject the shot's scene uses,
// a select with "Scene look" (`lookId: null`) and each live look of that subject; a change sends `shot.setLook` once.
import { useEffect, useState } from 'react';
import type { SceneDetailResult } from '@kine/schema';
import { getKine } from '../kine';
import { useKine, type KineState } from '../store';
import { Select, SelectItem } from '../ui/kit';
import { InspectorProp, InspectorSection } from './design/Inspector';

type Entity = Record<string, unknown>;
const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));
export const SCENE_LOOK = '';

export interface LookRow {
  subjectId: string;
  name: string;
  /** The shot's own look for the subject, or '' for the scene look. */
  value: string;
  options: { id: string; name: string }[];
}

/** One row per subject of the scene with the shot's live looks of it; a subject with no live look has no row. */
export function lookRows(detail: Pick<SceneDetailResult, 'location' | 'characters' | 'props'>, s: Pick<KineState, 'entities'>, shotId: string): LookRow[] {
  const subjects = [...(detail.location === null ? [] : [detail.location]), ...detail.characters, ...detail.props];
  const mine = new Map<string, string>();
  for (const r of Object.values(s.entities['shotLooks'] ?? {})) {
    const e = r as Entity;
    if (e['shot_id'] === shotId && typeof e['subject_id'] === 'string' && typeof e['look_id'] === 'string') mine.set(e['subject_id'], e['look_id']);
  }
  const looks = Object.entries(s.entities['looks'] ?? {}).map(([id, l]) => ({ id, ...(l as Entity) }) as Entity & { id: string });
  const rows: LookRow[] = [];
  for (const sub of subjects) {
    const options = looks
      .filter((l) => l['subject_id'] === sub.subjectId && (l['deleted_at'] === undefined || l['deleted_at'] === null))
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((l) => ({ id: l.id, name: typeof l['name'] === 'string' && l['name'] !== '' ? l['name'] : l.id }));
    if (options.length === 0) continue;
    const own = mine.get(sub.subjectId);
    rows.push({ subjectId: sub.subjectId, name: sub.name, value: own !== undefined && options.some((o) => o.id === own) ? own : SCENE_LOOK, options });
  }
  return rows;
}

type Send = (name: 'shot.setLook', payload: { shotId: string; subjectId: string; lookId: string | null }) => Promise<unknown>;

/** One change → one `shot.setLook`; "Scene look" sends `lookId: null`. A refusal comes back as its message. */
export async function setLookFlow(shotId: string, subjectId: string, value: string, send: Send): Promise<{ error: string } | { ok: true }> {
  try {
    await send('shot.setLook', { shotId, subjectId, lookId: value === SCENE_LOOK ? null : value });
  } catch (err) {
    return { error: message(err) };
  }
  return { ok: true };
}

export function ShotLookPickerView({ rows, error, busy = false, onPick }: { rows: readonly LookRow[]; error: string | null; busy?: boolean; onPick?: (subjectId: string, value: string) => void }) {
  if (rows.length === 0 && error === null) return null;
  return (
    <InspectorSection title="Looks">
      {rows.map((r) => (
        <InspectorProp key={r.subjectId} label={r.name}>
          <Select aria-label={`${r.name} look`} style={{ width: '100%' }} selectedKey={r.value} isDisabled={busy} onSelectionChange={(k) => onPick?.(r.subjectId, String(k))}>
            <SelectItem id={SCENE_LOOK}>Scene look</SelectItem>
            {r.options.map((o) => (
              <SelectItem key={o.id} id={o.id}>
                {o.name}
              </SelectItem>
            ))}
          </Select>
        </InspectorProp>
      ))}
      {error === null ? null : (
        <div className="k-field k-field--error">
          <span className="k-field__help" role="alert">
            {error}
          </span>
        </div>
      )}
    </InspectorSection>
  );
}

export function ShotLookPicker({ shotId }: { shotId: string }) {
  const projectId = useKine((s) => s.ui.projectId);
  const sceneId = useKine((s) => ((s.entities['shots']?.[shotId] as Entity | undefined)?.['scene_id'] as string | undefined) ?? '');
  const [detail, setDetail] = useState<SceneDetailResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (projectId === null || sceneId === '') return;
    let cancelled = false;
    getKine()
      .query('scene.detail', { sceneId }, `project:${projectId}`)
      .then((r) => void (!cancelled && setDetail(r)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, sceneId]);
  const looks = useKine((s) => s.entities['looks']);
  const shotLooks = useKine((s) => s.entities['shotLooks']);
  const rows = detail === null ? [] : lookRows(detail, { entities: { looks, shotLooks } } as Pick<KineState, 'entities'>, shotId);
  const pick = async (subjectId: string, value: string): Promise<void> => {
    if (projectId === null) return;
    setBusy(true);
    const r = await setLookFlow(shotId, subjectId, value, (name, payload) => getKine().command(name, payload, `project:${projectId}`));
    setError('error' in r ? r.error : null);
    setBusy(false);
  };
  return <ShotLookPickerView rows={rows} error={error} busy={busy} onPick={(sub, v) => void pick(sub, v)} />;
}
