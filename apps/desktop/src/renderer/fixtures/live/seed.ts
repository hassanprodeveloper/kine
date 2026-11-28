// Live-seeded fixtures (`?fixture=<name>&source=live`): the fixture data as a `project.snapshot` result, so the live
// ProjectScreen renders it through the real store. Dev and test builds only (FixtureRoot is gated in App.tsx).
// Ids are fixed ULIDs; times are fixed so every shot is the same.
import type { ProjectSnapshot, ScriptVersionEntry } from '@kine/schema';
import { POS, SCENES, SCRIPT, SHEETS, SHOTS } from '../canvas-data';
import { SCENE_REVIEW } from '../scene-data';
import type { Selection } from '../../store';

export interface LiveSeed {
  snapshot: ProjectSnapshot;
  /** The `script.versions` answer. */
  scriptVersions: ScriptVersionEntry[];
  /** The project screen's selection at start (it opens the matching right slot). */
  selection?: Selection;
}

const T = 1_700_000_000_000;
/** A fixed ULID: `01JFX` + zero padding + a two-digit serial (Crockford base32 digits only). */
const ulid = (n: number): string => `01JFX${String(n).padStart(21, '0')}`;

export const LIVE_PROJECT_ID = ulid(1);
const SCRIPT_VERSION_ID = ulid(2);

const SHEET_KEYS = ['ali', 'mara', 'ferryDeck', 'ticket'] as const;
const SHOT_KEYS = ['s01', 's02', 's03'] as const;

const project = (name: string): ProjectSnapshot['project'] => ({
  id: LIVE_PROJECT_ID,
  name,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  schema_version: 1,
  settings: {},
  style: {},
  script_locked_version_id: SCRIPT_VERSION_ID,
  paused_reason: null,
  created_at: T,
  updated_at: T,
});

type NodeRow = ProjectSnapshot['nodes'][number];
const node = (id: string, type: NodeRow['type'], at: { x: number; y: number }, extra: Partial<NodeRow> = {}): NodeRow => ({
  id,
  type,
  canvas: 'root',
  ref_id: null,
  idem_key: `fixture-${id}`,
  state: 'ready',
  state_reason: null,
  approval: 'none',
  x: at.x,
  y: at.y,
  created_at: T,
  updated_at: T,
  ...extra,
});

const scriptText = SCRIPT.preview.map((r) => r.text).join('');

/** The canvas-full-pipeline nodes that have a live node type: Script, the four Sheets, Scenes, three Shots. */
function pipelineSnapshot(name: string, sceneOverride?: { index: number; slugline: string; summary: string }): ProjectSnapshot {
  const ids = { script: ulid(10), scenes: ulid(11) };
  const sheetNode = (i: number): string => ulid(20 + i);
  const subjectId = (i: number): string => ulid(30 + i);
  const shotsNode = (i: number): string => ulid(40 + i);
  const sceneId = (i: number): string => ulid(50 + i);
  const lookId = (i: number, v: number): string => ulid(60 + i * 10 + v);

  const nodes: NodeRow[] = [
    node(ids.script, 'script', POS.script, { approval: 'approved', ref_id: SCRIPT_VERSION_ID }),
    node(ids.scenes, 'scenes', POS.scenes, { approval: 'approved', ref_id: SCRIPT_VERSION_ID }),
    ...SHEET_KEYS.map((k, i) => node(sheetNode(i), 'sheet', POS[k])),
    ...SHOT_KEYS.map((k, i) => node(shotsNode(i), 'shots', POS[k], { ref_id: sceneId(i), state: k === 's02' ? 'working' : 'ready' })),
  ];

  const scenes: ProjectSnapshot['scenes'] = SCENES.rows.map((row, i) => {
    const over = sceneOverride?.index === i ? sceneOverride : undefined;
    return {
      id: sceneId(i),
      order_key: `a${i}`,
      folder_name: row.no,
      slugline: over?.slugline ?? row.title,
      summary: over?.summary ?? row.meta,
      location_subject_id: null,
      est_duration_sec: null,
      style_override: null,
      approved_at: typeof row.status === 'object' && row.status.label !== 'Not approved' && row.status.label !== 'In progress' ? T : null,
      shots_node_id: i < SHOT_KEYS.length ? shotsNode(i) : null,
      autopilot: null,
    };
  });

  const sheets = SHEETS.filter((s) => (SHEET_KEYS as readonly string[]).includes(s.key));
  const subjects: ProjectSnapshot['subjects'] = sheets.map((s, i) => ({
    id: subjectId(i),
    kind: s.sheetKind,
    name: s.name,
    slug: s.key,
    fields: {},
    node_id: sheetNode(i),
  }));
  const looks: ProjectSnapshot['looks'] = sheets.flatMap((s, i) =>
    s.variants.map((v, j) => ({
      id: lookId(i, j),
      subject_id: subjectId(i),
      name: v.label,
      slug: v.label.toLowerCase(),
      description: '',
      locked_sheet_asset_id: null,
      locked_at: null,
      voice_ref_asset_id: null,
      derived_from_look_id: null,
      panel_crops: null,
    })),
  );

  // No shot cards are seeded: every scene with a Shots node gets an empty entry, as `project.snapshot` returns (S2-T04a).
  const shotsCards = Object.fromEntries(scenes.flatMap((s) => (s.shots_node_id === null ? [] : [[s.shots_node_id, [] as string[]]])));
  return { project: project(name), lastSeq: 0, nodes, scenes, subjects, looks, identities: [], cards: [], takes: [], attempts: [], shots: [], shotsCards };
}

const scriptVersions: ScriptVersionEntry[] = [
  { id: SCRIPT_VERSION_ID, version: 1, source: 'pasted', sha256: '0'.repeat(64), createdAt: T, approvedAt: T, text: scriptText },
];

// Shots node count follows canvas-data.ts SHOTS (one per scene with shots).
if (SHOTS.length !== SHOT_KEYS.length) throw new Error('live seed: SHOTS and SHOT_KEYS disagree');

/** Seeds by fixture name; the scene seed puts the scene-review scene (S05) into the Scenes node. */
export const LIVE_SEEDS: Record<string, LiveSeed> = {
  'canvas-full-pipeline': { snapshot: pipelineSnapshot('The Last Ferry'), scriptVersions },
  // The reference selects a shot in S02, so the inspector frame is open (its content comes in S4).
  'canvas-app-view': { snapshot: pipelineSnapshot('The Last Ferry'), scriptVersions, selection: { kind: 'node', id: ulid(41) } },
  'scene-review': {
    snapshot: pipelineSnapshot('The Last Ferry', { index: 4, slugline: SCENE_REVIEW.slugline, summary: SCENE_REVIEW.summary }),
    scriptVersions,
  },
};
