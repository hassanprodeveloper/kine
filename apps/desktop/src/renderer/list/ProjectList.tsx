// List view of the project (PL-43, DL-73 amended): scenes in script order, each with its shots (status, selected take,
// model). Read-and-open only: a row selects the scene or the shot's card, which opens the same right panel as the canvas.
import { useMemo } from 'react';
import { select, useKine, type KineState } from '../store';
import { sortedScenes } from '../nodes/ScenesNode';

type Ent = Record<string, unknown>;

export interface ListShot {
  id: string;
  label: string;
  status: string;
  model: string | null;
  /** The shot video card's id (what a click selects), null while the shot has no card. */
  cardId: string | null;
  take: string | null;
}
export interface ListScene {
  id: string;
  label: string;
  approved: boolean;
  shots: ListShot[];
}

/** Rows from the store slices, in script order (scene and shot `order_key`). Pure. */
export function buildList(s: Pick<KineState, 'entities'>): ListScene[] {
  const shots = Object.entries((s.entities['shots'] ?? {}) as Record<string, Ent>);
  const cards = Object.entries((s.entities['cards'] ?? {}) as Record<string, Ent>);
  const takes = (s.entities['takes'] ?? {}) as Record<string, Ent>;
  return sortedScenes(s.entities['scenes']).map((sc, si) => ({
    id: sc.id,
    label: `S${String(si + 1).padStart(2, '0')} ${(sc.slugline ?? '').trim() || 'Missing slugline'}`,
    approved: sc.approved_at !== null,
    shots: shots
      .filter(([, sh]) => sh['scene_id'] === sc.id)
      .sort(([, a], [, b]) => String(a['order_key']).localeCompare(String(b['order_key'])))
      .map(([id, sh], i) => {
        const card = cards.find(([, c]) => c['shot_id'] === id && c['kind'] === 'shot_video');
        const takeId = card?.[1]['selected_take_id'];
        const take = typeof takeId === 'string' ? takes[takeId] : undefined;
        return {
          id,
          label: `SH${String(i + 1).padStart(2, '0')}`,
          status: String(sh['status'] ?? '').replace(/_/g, ' '),
          model: typeof sh['model_id'] === 'string' ? sh['model_id'] : null,
          cardId: card?.[0] ?? null,
          take: take === undefined ? null : `Take ${String(take['number'])}`,
        };
      }),
  }));
}

export function ProjectList() {
  const entities = useKine((s) => s.entities);
  const selection = useKine((s) => s.ui.selection);
  const scenes = useMemo(() => buildList({ entities }), [entities]);
  if (scenes.length === 0) {
    return <div role="region" aria-label="Film list" style={{ padding: 'var(--space-5)', paddingTop: 'var(--space-8)' }}>No scenes yet</div>;
  }
  return (
    <div role="region" aria-label="Film list" style={{ height: '100%', overflow: 'auto', padding: 'var(--space-4)', paddingTop: 'var(--space-8)', boxSizing: 'border-box' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', color: 'var(--text)' }}>
        <thead>
          <tr>
            <th align="left">Scene / shot</th>
            <th align="left">Status</th>
            <th align="left">Selected take</th>
            <th align="left">Model</th>
          </tr>
        </thead>
        <tbody>
          {scenes.map((sc) => (
            <ListRows key={sc.id} scene={sc} selectedId={selection?.id ?? null} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ListRows({ scene, selectedId }: { scene: ListScene; selectedId: string | null }) {
  const open = (kind: 'scene' | 'card', id: string): void => select({ kind, id });
  const on = (id: string): string | undefined => (selectedId === id ? 'var(--surface-hover)' : undefined);
  return (
    <>
      <tr
        tabIndex={0}
        aria-selected={selectedId === scene.id}
        style={{ cursor: 'pointer', background: on(scene.id), fontWeight: 600 }}
        onClick={() => open('scene', scene.id)}
        onKeyDown={(e) => e.key === 'Enter' && open('scene', scene.id)}
      >
        <td>{scene.label}</td>
        <td>{scene.approved ? 'approved' : ''}</td>
        <td />
        <td />
      </tr>
      {scene.shots.map((sh) => (
        <tr
          key={sh.id}
          tabIndex={sh.cardId === null ? -1 : 0}
          aria-selected={sh.cardId !== null && selectedId === sh.cardId}
          style={{ cursor: sh.cardId === null ? 'default' : 'pointer', background: sh.cardId === null ? undefined : on(sh.cardId) }}
          onClick={() => sh.cardId !== null && open('card', sh.cardId)}
          onKeyDown={(e) => e.key === 'Enter' && sh.cardId !== null && open('card', sh.cardId)}
        >
          <td style={{ paddingLeft: 'var(--space-5)' }}>{sh.label}</td>
          <td>{sh.status}</td>
          <td>{sh.take ?? '—'}</td>
          <td>{sh.model ?? '—'}</td>
        </tr>
      ))}
    </>
  );
}
