import { TrackerRunningPayloadSchema, TrackerRunningResultSchema, type TrackerRunningResult } from '@kine/schema';
import { projects } from '../app/schema';
import type { SqliteDb } from '../db/sqlite';
import { defineQuery } from './define';

type Item = TrackerRunningResult['groups'][number]['items'][number];

interface Row {
  attempt_id: string;
  state: Item['state'];
  created_at: number;
  model_id: string | null;
  kind: 'sheet' | 'shot_video' | 'studio' | 'keyframe_start' | 'keyframe_end';
  card_id: string;
  request_json: string;
  subject_id: string | null;
  subject_name: string | null;
  look_id: string | null;
  look_name: string | null;
  shot_id: string | null;
  shot_folder: string | null;
  scene_id: string | null;
  scene_folder: string | null;
  shots_node_id: string | null;
}

const PROMPT_LABEL = 48;
const FRAME_WORD = { keyframe_start: 'Start frame', keyframe_end: 'End frame' } as const;

function number(folder: string | null, prefix: string, orderedIds: string[], id: string | null): number {
  const m = folder === null ? null : new RegExp(`^${prefix}(\\d+)`).exec(folder);
  if (m !== null) return Number(m[1]);
  return orderedIds.indexOf(id ?? '') + 1;
}

function promptOf(json: string): string {
  try {
    const p = (JSON.parse(json) as { prompt?: unknown }).prompt;
    return typeof p === 'string' ? p : '';
  } catch {
    return '';
  }
}

/** Running attempts of one database (the set `tracker.activity` counts), oldest first (DL-83). */
export function runningItems(sqlite: SqliteDb, modelName: (id: string) => string | undefined): Item[] {
  const rows = sqlite
    .prepare(
      `SELECT a.id AS attempt_id, a.state, a.created_at, COALESCE(j.model_id, t.model_id) AS model_id, c.kind, c.id AS card_id, t.request_json,
              su.id AS subject_id, su.name AS subject_name, l.id AS look_id, l.name AS look_name,
              sh.id AS shot_id, sh.folder_name AS shot_folder, sc.id AS scene_id, sc.folder_name AS scene_folder, sc.shots_node_id
         FROM attempt a
         JOIN take t ON t.id = a.take_id
         JOIN card c ON c.id = t.card_id
         LEFT JOIN job j ON j.attempt_id = a.id
         LEFT JOIN look l ON l.id = c.look_id
         LEFT JOIN subject su ON su.id = l.subject_id
         LEFT JOIN shot sh ON sh.id = c.shot_id
         LEFT JOIN scene sc ON sc.id = sh.scene_id
        WHERE a.state IN ('submitting', 'generating', 'downloading')
        ORDER BY a.created_at, a.id`,
    )
    .all() as Row[];
  const sceneOrder = (sqlite.prepare('SELECT id FROM scene ORDER BY order_key, id').all() as { id: string }[]).map((r) => r.id);
  const items: Item[] = [];
  for (const r of rows) {
    const base = { attemptId: r.attempt_id, state: r.state, startedAt: r.created_at, modelName: r.model_id === null ? '' : (modelName(r.model_id) ?? r.model_id) };
    if (r.kind === 'sheet') {
      items.push({ ...base, kind: 'sheet', label: `${r.subject_name ?? ''} · ${r.look_name ?? ''}`, target: { subjectId: r.subject_id ?? '', lookId: r.look_id ?? '', cardId: r.card_id } });
    } else if (r.kind === 'shot_video' || r.kind in FRAME_WORD) {
      // A start/end frame is listed under its shot (it is counted by tracker.activity, so the list must show it too).
      const shotIds = (sqlite.prepare('SELECT id FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(r.scene_id) as { id: string }[]).map((s) => s.id);
      const shot = `S${number(r.scene_folder, 'S', sceneOrder, r.scene_id)} · Shot ${number(r.shot_folder, 'SH', shotIds, r.shot_id)}`;
      const frame = FRAME_WORD[r.kind as keyof typeof FRAME_WORD];
      const label = frame === undefined ? shot : `${shot} · ${frame}`;
      items.push({ ...base, kind: 'shot_video', label, target: { cardId: r.card_id, nodeId: r.shots_node_id ?? '' } });
    } else if (r.kind === 'studio') {
      items.push({ ...base, kind: 'studio', label: promptOf(r.request_json).slice(0, PROMPT_LABEL), target: { cardId: r.card_id } });
    }
  }
  return items;
}

export const query = defineQuery({
  type: 'tracker.running',
  payload: TrackerRunningPayloadSchema,
  result: TrackerRunningResultSchema,
  stream: 'app',
  handle(ctx) {
    const { engine } = ctx;
    const catalog = engine.get('catalog');
    const modelName = (id: string): string | undefined => catalog.get(id)?.displayName;
    const groups: TrackerRunningResult['groups'] = [];
    for (const r of engine.get('appDb').orm.select({ id: projects.id, name: projects.name, kind: projects.kind }).from(projects).all()) {
      const p = engine.get('projects').current(r.id);
      if (p === undefined) continue;
      const items = runningItems(p.db.sqlite, modelName);
      if (items.length > 0) groups.push({ projectId: r.id, projectName: r.kind === 'studio' ? 'Studio' : r.name, items });
    }
    return { groups };
  },
});
