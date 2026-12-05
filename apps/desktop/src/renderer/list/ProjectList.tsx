// List view of the project (PL-43, DL-73 amended): scenes in script order, each with its shots (status, selected take,
// model). Read-and-open only: a row selects the scene or the shot's card, which opens the same right panel as the canvas.
import { useMemo } from 'react';
import { select, useKine, type KineState } from '../store';
import { Cell, Column, Row, Table, TableBody, TableHeader } from '../ui/kit';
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

export interface ListRow {
  id: string;
  kind: 'scene' | 'card';
  cells: [string, string, string, string];
  /** A shot with no card has nothing to open. */
  disabled: boolean;
  indent: boolean;
}

/** One row per scene, then one per shot, in script order. Pure; `id` is the scene id or the shot's card id. */
export function listRows(scenes: ListScene[]): ListRow[] {
  return scenes.flatMap((sc) => [
    { id: sc.id, kind: 'scene' as const, cells: [sc.label, sc.approved ? 'approved' : '', '', ''] as ListRow['cells'], disabled: false, indent: false },
    ...sc.shots.map((sh) => ({
      id: sh.cardId ?? sh.id,
      kind: 'card' as const,
      cells: [sh.label, sh.status, sh.take ?? '—', sh.model ?? '—'] as ListRow['cells'],
      disabled: sh.cardId === null,
      indent: true,
    })),
  ]);
}

const open = (kind: 'scene' | 'card', id: string): void => select({ kind, id });

export function ProjectList() {
  const entities = useKine((s) => s.entities);
  const selection = useKine((s) => s.ui.selection);
  const rows = useMemo(() => listRows(buildList({ entities })), [entities]);
  if (rows.length === 0) {
    return <div role="region" aria-label="Film list" style={{ padding: 'var(--space-5)', paddingTop: 'var(--space-8)' }}>No scenes yet</div>;
  }
  const selected = selection !== null && rows.some((r) => r.id === selection.id && !r.disabled) ? [selection.id] : [];
  return (
    <div role="region" aria-label="Film list" style={{ height: '100%', overflow: 'auto', padding: 'var(--space-4)', paddingTop: 'var(--space-12)', boxSizing: 'border-box' }}>
      <Table
        aria-label="Film list"
        style={{ tableLayout: 'fixed' }}
        selectionMode="single"
        selectionBehavior="replace"
        selectedKeys={selected}
        disabledKeys={rows.filter((r) => r.disabled).map((r) => r.id)}
        onRowAction={(key) => {
          const row = rows.find((r) => r.id === key);
          if (row !== undefined) open(row.kind, row.id);
        }}
      >
        <TableHeader>
          <Column id="name" isRowHeader width="1fr">
            Scene / shot
          </Column>
          <Column id="status" width={150}>Status</Column>
          <Column id="take" width={140}>Selected take</Column>
          <Column id="model" width={160}>Model</Column>
        </TableHeader>
        <TableBody items={rows}>
          {(r) => (
            <Row id={r.id}>
              <Cell>
                <span style={{ fontWeight: r.kind === 'scene' ? 600 : undefined, paddingLeft: r.indent ? 'var(--space-5)' : undefined, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}>{r.cells[0]}</span>
              </Cell>
              <Cell><span style={{ whiteSpace: 'nowrap' }}>{r.cells[1]}</span></Cell>
              <Cell><span style={{ whiteSpace: 'nowrap' }}>{r.cells[2]}</span></Cell>
              <Cell><span style={{ whiteSpace: 'nowrap' }}>{r.cells[3]}</span></Cell>
            </Row>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
