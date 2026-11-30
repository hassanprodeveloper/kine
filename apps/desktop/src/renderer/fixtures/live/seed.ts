// Live-seeded fixtures (`?fixture=<name>&source=live`): the fixture data as a `project.snapshot` result, so the live
// ProjectScreen renders it through the real store. Dev and test builds only (FixtureRoot is gated in App.tsx).
// Ids are fixed ULIDs; times are fixed so every shot is the same.
import type { ProjectSnapshot, SceneDetailResult, ScriptVersionEntry } from '@kine/schema';
import { POS, SCENES, SCRIPT, SHEETS, SHOTS } from '../canvas-data';
import { SCENE_REVIEW, type SceneAssetData } from '../scene-data';
import type { Selection } from '../../store';
import type { SeedMedia } from './media';

export interface LiveSeed {
  snapshot: ProjectSnapshot;
  /** The `script.versions` answer. */
  scriptVersions: ScriptVersionEntry[];
  /** The project screen's selection at start (it opens the matching right slot). */
  selection?: Selection;
  /** The `scene.detail` answers by scene id (S2-T11a): the Scenes rows and the scene panel read them. */
  sceneDetails?: Record<string, SceneDetailResult>;
  /** Placeholder media by asset id (PLAN §3 rule 8): the live fixture serves these instead of `app-media://`. */
  media?: SeedMedia;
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

/** "3 characters · Ferry deck · 1:12" (reference/canvas-full-pipeline.html Scenes rows) -> its parts. */
const parseMeta = (meta: string): { characters: number; location: string; seconds: number } | null => {
  const m = /^(\d+) characters? · (.+) · (\d+):(\d{2})$/.exec(meta);
  return m === null ? null : { characters: Number(m[1]), location: m[2]!, seconds: Number(m[3]) * 60 + Number(m[4]) };
};
const rowDuration = (meta: string): number | null => parseMeta(meta)?.seconds ?? null;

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
      est_duration_sec: rowDuration(row.meta),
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

const STATUS_OF: Record<string, SceneDetailResult['status']> = {
  'All approved': 'all_shots_approved',
  'In progress': 'in_progress',
  Approved: 'approved',
  'Not approved': 'not_approved',
};

const NO_FILM_LOOK: SceneDetailResult['filmLook'] = { overridden: false, lens: null, lighting: null, palette: null, filmLook: null, freeText: null };

/**
 * The `scene.detail` answer of every seeded scene, from the reference rows (status label, "3 characters · Ferry deck · 1:12").
 * The scene given as `review` also carries the scene-review panel content (scene-data.ts SCENE_REVIEW); the others list no
 * characters, props or text, because the reference draws none for them. Asset ids are fixed ULIDs of locked sheets.
 */
function sceneDetails(snapshot: ProjectSnapshot, review?: { index: number }): Record<string, SceneDetailResult> {
  const use = (a: SceneAssetData, n: number): SceneDetailResult['characters'][number] => ({
    subjectId: ulid(200 + n),
    name: a.name,
    lookUsed: { lookId: ulid(300 + n), name: a.look, lockedAssetId: ulid(400 + n) },
  });
  return Object.fromEntries(
    snapshot.scenes.map((scene, i) => {
      const row = SCENES.rows[i]!;
      const meta = parseMeta(row.meta);
      const label = typeof row.status === 'object' ? row.status.label : 'Approved';
      const isReview = review?.index === i;
      const detail: SceneDetailResult = {
        id: scene.id,
        number: i + 1,
        name: scene.slugline,
        status: STATUS_OF[label] ?? 'approved',
        scriptVersionId: SCRIPT_VERSION_ID,
        slugline: scene.slugline,
        estDurationSec: scene.est_duration_sec,
        characterCount: meta?.characters ?? 0,
        location: meta === null ? null : { subjectId: ulid(250 + i), name: meta.location, lookUsed: isReview ? use(SCENE_REVIEW.locationAndProps[0]!, 5).lookUsed : null },
        summary: scene.summary,
        text: isReview ? SCENE_REVIEW.sceneText.map((r) => r.text).join('') : null,
        characters: isReview ? SCENE_REVIEW.characters.map((c, n) => use(c, n)) : [],
        props: isReview ? SCENE_REVIEW.locationAndProps.slice(1).map((p, n) => use(p, 6 + n)) : [],
        filmLook: NO_FILM_LOOK,
        approved: scene.approved_at !== null,
        shotsNodeId: scene.shots_node_id,
      };
      return [scene.id, detail];
    }),
  );
}

/** The scene-review scene (S05) is the fifth reference row. */
const REVIEW_INDEX = 4;

const pipelineSeed = (selection?: Selection, review?: { index: number }): LiveSeed => {
  const snapshot = pipelineSnapshot(
    'The Last Ferry',
    review === undefined ? undefined : { index: review.index, slugline: SCENE_REVIEW.slugline, summary: SCENE_REVIEW.summary },
  );
  const details = sceneDetails(snapshot, review);
  const media = review === undefined ? undefined : reviewMedia(details[snapshot.scenes[review.index]!.id]!);
  return { snapshot, scriptVersions, sceneDetails: details, ...(media !== undefined ? { media } : {}), ...(selection !== undefined ? { selection } : {}) };
};

/**
 * The placeholder of every locked sheet the scene-review panel shows (five: three characters, the location, one prop),
 * by the asset id its look uses, from the reference placeholders (scene-data.ts). PLAN §3 rule 8.
 */
function reviewMedia(detail: SceneDetailResult): SeedMedia {
  const looks = [...detail.characters.map((c) => c.lookUsed), detail.location?.lookUsed ?? null, ...detail.props.map((p) => p.lookUsed)];
  const images = [...SCENE_REVIEW.characters, ...SCENE_REVIEW.locationAndProps].map((a) => a.image);
  const media: SeedMedia = {};
  looks.forEach((look, n) => {
    if (look?.lockedAssetId != null) media[look.lockedAssetId] = { kind: 'sheet', image: images[n]! };
  });
  return media;
}

/** Seeds by fixture name; the scene seed puts the scene-review scene (S05) into the Scenes node and selects it. */
export const LIVE_SEEDS: Record<string, LiveSeed> = {
  'canvas-full-pipeline': pipelineSeed(),
  // The reference selects a shot in S02, so the inspector frame is open (its content comes in S4).
  'canvas-app-view': pipelineSeed({ kind: 'node', id: ulid(41) }),
  // The reference has the S05 panel open: a `scene` selection opens the right slot's scene panel (R1).
  'scene-review': pipelineSeed({ kind: 'scene', id: ulid(50 + REVIEW_INDEX) }, { index: REVIEW_INDEX }),
};
