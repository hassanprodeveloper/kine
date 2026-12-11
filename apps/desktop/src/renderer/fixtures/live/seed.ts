// Live-seeded fixtures (`?fixture=<name>&source=live`): the fixture data as a `project.snapshot` result, so the live
// ProjectScreen renders it through the real store. Dev and test builds only (FixtureRoot is gated in App.tsx).
// Ids are fixed ULIDs; times are fixed so every shot is the same.
import { buildDefaultMask } from '../../editor/masks';
import { hexColor } from '../../editor/render/graphics/params';
import { emptyEditorProject, snapToFrame, TICKS_PER_SECOND } from '@kine/schema';
import { resolveCaptionStyle } from '../../editor/captions/build';
import type { CatalogModelsResult, EditorProject, EditorWaveform, EditorSyncChange, EditorSyncOffer, LlmUsageLimits, PreflightIssueDto, ProjectSnapshot, QueryMap, SceneDetailResult, SceneEditsResult, ScriptVersionEntry } from '@kine/schema';
import { EMPTY_SHEETS, IDEA, POS, SCENES, SCRIPT, SHEETS, SHOTS } from '../canvas-data';
import { HOME_A_HISTORY, HOME_A_MODELS, HOME_A_TOTAL, POSTER_SHADE } from '../home-a-data';
import { SCENE_APPROVED, SCENE_REVIEW, type SceneAssetData, type SceneData } from '../scene-data';
import type { Selection } from '../../store';
import type { SeedMedia } from './media';

export interface LiveSeed {
  snapshot: ProjectSnapshot;
  /** The `storage.freeSpace` answer (S5-T09b): 412 GB free as every reference draws it. */
  freeBytes: number;
  /** The `tracker.activity` answer: generations running (1 on the canvas and scene screens, 2 on Home, Providers and Skills). */
  running: number;
  /** The `tracker.running` answer (DL-83): the running generations grouped by project; each `startedAt` is how many ms ago it began (the stub adds the ticker clock). */
  runningGroups?: QueryMap['tracker.running']['result']['groups'];
  /** The `llm.usageLimits` answer (DL-81): a Claude Code reading, 42 % of the 5-hour session and 61 % of the week. */
  usage?: LlmUsageLimits;
  /** The `provider.list` answer: BytePlus connected and Kling without a key. */
  providers: QueryMap['provider.list']['result']['providers'];
  /** The `script.versions` answer. */
  scriptVersions: ScriptVersionEntry[];
  /** The `script.lastReview` answer (A-U13-6); null when absent. */
  scriptLastReview?: QueryMap['script.lastReview']['result'];
  /** The project screen's selection at start (it opens the matching right slot). */
  selection?: Selection;
  /** The `scene.detail` answers by scene id (S2-T11a): the Scenes rows and the scene panel read them. */
  sceneDetails?: Record<string, SceneDetailResult>;
  /** Placeholder media by asset id (PLAN §3 rule 8): the live fixture serves these instead of `app-media://`. */
  media?: SeedMedia;
  /** UI state set after `selection` and `rightPanel` (S2-T11b), never overwriting them: the open approve confirmation (R3). */
  /** E4-T04: the path `export.editor` answers (A-E4-2); `fast` when absent. */
  editorExportPath?: 'fast' | 'render';
  /** E4-T04: how the stub engine ends an editor export: `done` (default), `hold` (stays running until `export.cancel`) or `delivery-failed`. */
  editorExportOutcome?: 'done' | 'hold' | 'delivery-failed';
  /** E8-T01d: the state of each transcription model the stub answers for `transcribe.models` (absent when not listed). */
  transcribeModels?: Partial<Record<'whisper-tiny' | 'whisper-small' | 'whisper-large-v3-turbo', 'absent' | 'downloading' | 'ready' | 'failed'>>;
  /** The `editor.get` answer (DL-134); the stub answers an empty project at 24 fps when absent. */
  editor?: QueryMap['editor.get']['result'];
  /** The project `editor.assemble` stores at rev 1 on the first open (E1-T02b); the stub answers `assembled:false` when absent. */
  editorAssembled?: EditorProject;
  /** E5-T03b: stored waveform summaries by asset id; `editor.saveWaveform` adds to it. */
  editorWaveforms?: Record<string, EditorWaveform>;
  /** E2-T03b (A-E2-10): what the engine does while the editor is open. `StubPort.step()` sends the next step's events as one frame; the next `editor.sync` stores its project. */
  editorSyncSteps?: { events: { type: string; entityId: string; data: unknown }[]; project: EditorProject }[];
  /** E2-T04: the offers `editor.sync` answers while none is accepted. */
  editorOffers?: EditorSyncOffer[];
  /** E2-T04: offer id → the project stored (at rev + 1) when that offer is accepted. */
  editorAccepted?: Record<string, EditorProject>;
  /** E2-T04: the "Rebuild from canvas" dry-run changes, and the project a real rebuild stores. */
  editorRebuild?: { changes: EditorSyncChange[]; project: EditorProject };
  ui?: { view?: 'canvas' | 'list' | 'editor'; approveSceneId?: string | null; sceneEditDraft?: { sceneId: string; text: string } | null; scriptPanel?: { nodeId: string; versionId: string | null; mode: 'view' | 'paste' | 'edit' } | null };
  /** The `scene.edits` answers by scene id (S4-T06): the Edit with Claude exchanges as `scene.editWithClaude` stores them. */
  sceneEdits?: Record<string, SceneEditsResult>;
  /** A fixed clock (ms) the ticker reads instead of `Date.now()`, so a generating card shows the reference's "0:42" (S4-T09). */
  clock?: number;
  /** The Idea content by idea node id (S4-T14): there is no idea table (U20), so the store's `ideas` slice is filled from here. */
  ideas?: Record<string, { logline: string; structure: string; chips: string[] }>;
  /** The `projects.list` answer (S5-T11a): the sidebar's projects. Present only on a Home seed, which `LiveFixture` renders as `HomeScreen`. */
  projects?: QueryMap['projects.list']['result']['projects'];
  /** The `studio.history` rows, newest first (S5-T11a); the stub filters them by the query and answers `total` (H12). */
  studioHistory?: QueryMap['studio.history']['result']['items'];
  /** The unfiltered `total` when only part of the history is seeded (the reference counts 128; 12 cards are loaded). */
  studioTotal?: number;
  /** The `skill.list` answer (S6-T26); the stub answers `[]` when absent. */
  skills?: QueryMap['skill.list']['result'];
  /** The `skill.selection` names (S6-T26); the stub answers `[]` when absent. */
  skillSelection?: string[];
  /** The `catalog.models` answer (S5-T11b): the composer's models, option specs and which providers have a key. */
  catalog?: CatalogModelsResult;
  /** The `film.guide` answer (S18-T06): a template guide on a briefed film; the stub answers all-null when absent. */
  guide?: QueryMap['film.guide']['result'];
  /** The `take.detail` answers by take id (S20-T07): the overlay reads them. */
  takeDetails?: Record<string, QueryMap['take.detail']['result']>;
  /** The `take.issues` answers by take id (S20-T07): the issues `take.analyzeIssue` finds, as the stub returns them after it. */
  takeIssues?: Record<string, QueryMap['take.issues']['result']['issues']>;
  /** The `lessons.list` answer (S21-T07): the film's lessons; the stub filters them by `status`. */
  lessons?: QueryMap['lessons.list']['result']['lessons'];
  /** The `take.reviseEstimate` answer (S20-T07). */
  reviseEstimate?: QueryMap['take.reviseEstimate']['result'];
  /** The `shot.promptPreview` answers by shot id (U6-T05): the inspector's Next prompt section. */
  promptPreviews?: Record<string, QueryMap['shot.promptPreview']['result']>;
  /** The `shot.cuts` answers by shot id (U8-T05): the inspector's Cuts section; the stub answers only where this is set. */
  shotCuts?: Record<string, QueryMap['shot.cuts']['result']>;
  /** The `shot.preflight` issues by shot id (SA2-T02): the stub answers them and `shot.fixIssues` removes the named ones. */
  shotIssues?: Record<string, PreflightIssueDto[]>;
  /** SA2-T03 (DL-131 (4)): `shot.fixIssues` answers this `overrideProposal` and changes nothing else; `shot.update {prompt}` applies it. */
  shotOverrideProposal?: string;
  /** SA2-T03: `shot.update {prompt}` is refused with this message (a `multi_cut:` shot). */
  shotUpdateRefuses?: string;
  /** `shot.fixIssues` is refused (SA2-T02): the Issues section shows the alert. */
  shotFixFails?: boolean;
  /** The `film.context` answer (U6-T05): the Film context dialog's markdown. */
  filmContext?: QueryMap['film.context']['result'];
  /** The `project.preferences` answer (U6-T05): the Preferences and Style dialogs and the Film node's style chip. */
  preferences?: QueryMap['project.preferences']['result'];
  /** The `style.candidates` answer (U6-T05): the Style dialog's test images. */
  styleCandidates?: QueryMap['style.candidates']['result'];
  /** The `credits.ledger` answer (U6-T05): the Credits dialog's entries and red-line flags. */
  creditsLedger?: QueryMap['credits.ledger']['result'];
  /** The `director.lastReview` answer (U6-T05): the Director review dialog's last review. */
  directorLastReview?: QueryMap['director.lastReview']['result'];
  /** The `treatment.get` answer (U6-T05): the Treatment dialog's stored treatment. */
  treatment?: QueryMap['treatment.get']['result'];
  /** The `director.story` answer (U6-T05): the Treatment dialog's story findings. */
  directorStory?: QueryMap['director.story']['result'];
  /** The `treatment.differ` answer (U6-T05): the Treatment dialog's comparison findings. */
  treatmentDiffer?: QueryMap['treatment.differ']['result'];
}

const T = 1_700_000_000_000;

/** The status bar's Claude Code reading (DL-81); the S6 live fixture seeds the same one. */
export const STATUS_BAR_USAGE: LlmUsageLimits = {
  backend: 'claude-cli',
  observedAt: T,
  windows: [
    { id: 'session', usedPercent: 42, resetsAt: T + (2 * 60 + 14) * 60_000, status: 'allowed' },
    { id: 'weekly', usedPercent: 61, resetsAt: T + (3 * 24 + 4) * 3_600_000, status: 'allowed' },
  ],
};

/** A fixed ULID: `01JFX` + zero padding + a two-digit serial (Crockford base32 digits only). */
const ulid = (n: number): string => `01JFX${String(n).padStart(21, '0')}`;

export const LIVE_PROJECT_ID = ulid(1);
const SCRIPT_VERSION_ID = ulid(2);

/** The status bar's seeded answers (S5-T09b): 412 GB free and one generation running, as the canvas and scene references draw them; BytePlus connected, Kling without a key. */
/** E5-T05b: the `provider.list` row a saved Freesound key adds. */
export const FREESOUND_PROVIDER_ROW: LiveSeed['providers'][number] = { id: 'freesound', name: 'Freesound', modelSummary: 'Sound search', state: 'connected', reason: null, last4: 'last', testedAt: null, waitingJobs: 0, running: 0, spend: null, settings: [] };

const STATUS_BAR: Pick<LiveSeed, 'freeBytes' | 'running' | 'providers' | 'usage' | 'runningGroups'> = {
  usage: STATUS_BAR_USAGE,
  // DL-83: the open project (Ali's default sheet, S02 SH02's video), a second project's shot, and a studio image.
  runningGroups: [
    {
      projectId: LIVE_PROJECT_ID,
      projectName: 'The Last Ferry',
      items: [
        { attemptId: ulid(900), kind: 'sheet', label: 'Ali · default', modelName: 'Seedream 4.0', state: 'generating', startedAt: 2 * 60_000, target: { subjectId: ulid(30), lookId: ulid(60) } },
        { attemptId: ulid(901), kind: 'shot_video', label: 'S02 · Shot 2', modelName: 'Seedance 2.5', state: 'downloading', startedAt: 5 * 60_000, target: { cardId: selectedShotCardId(), nodeId: ulid(41) } },
      ],
    },
    {
      projectId: ulid(100),
      projectName: 'Card Film',
      items: [{ attemptId: ulid(902), kind: 'shot_video', label: 'S01 · Shot 1', modelName: 'Seedance 2.5', state: 'submitting', startedAt: 60 * 60_000, target: { cardId: ulid(1000), nodeId: ulid(40) } }],
    },
    { projectId: 'studio', projectName: 'Studio', items: [{ attemptId: ulid(903), kind: 'studio', label: 'A ferry at dusk, wide shot', modelName: 'Seedream 4.0', state: 'generating', startedAt: 60_000, target: {} }] },
  ],
  freeBytes: 412 * 10 ** 9,
  running: 1,
  providers: [
    { id: 'byteplus', name: 'BytePlus', modelSummary: 'Seedance 2.5, Seedream 4.0', state: 'connected', reason: null, last4: 'a91f', testedAt: T, waitingJobs: 0, running: 1, spend: null, settings: [] },
    { id: 'kling', name: 'Kling', modelSummary: 'Kling 2.1', state: 'not_connected', reason: null, last4: null, testedAt: null, waitingJobs: 0, running: 0, spend: null, settings: [] },
  ],
};
export const IDEA_NODE_ID = ulid(72);
const IDEA_CONTENT = { logline: IDEA.logline, structure: IDEA.structure, chips: [...IDEA.chips] };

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
  brief: null,
  video_type: 'custom',
  preferences: { fields: {}, custom: [], profileOverrides: {} },
  benchmark: null,
  style_policy: { inAssetImages: true, inVideoPrompts: true },
  style_lock: null,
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

interface SheetSpec {
  sheetKind: ProjectSnapshot['subjects'][number]['kind'];
  name: string;
  key?: string;
  variants: ReadonlyArray<{ label: string }>;
}

/** The subject and look rows of sheet specs (`SHEETS`, `EMPTY_SHEETS`): one subject per node, one look per variant. */
function sheetRows(
  sheets: readonly SheetSpec[],
  subjectId: (i: number) => string,
  lookId: (i: number, v: number) => string,
  nodeId: (i: number) => string,
): Pick<ProjectSnapshot, 'subjects' | 'looks'> {
  const subjects: ProjectSnapshot['subjects'] = sheets.map((s, i) => ({
    id: subjectId(i),
    kind: s.sheetKind,
    name: s.name,
    slug: s.key ?? s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    fields: {},
    node_id: nodeId(i),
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
      panel_crops: null, variant_kind: null,
    })),
  );
  return { subjects, looks };
}

/** The canvas-full-pipeline nodes that have a live node type: Script, the four Sheets, Scenes, three Shots, Film and the Video editor. */
function pipelineSnapshot(name: string, sceneOverride?: { index: number; slugline: string; summary: string; seconds: number | null }): { snapshot: ProjectSnapshot; media: SeedMedia } {
  const ids = { script: ulid(10), scenes: ulid(11) };
  const elementsNode = (): string => ulid(73);
  const subjectId = (i: number): string => ulid(30 + i);
  const shotsNode = (i: number): string => ulid(40 + i);
  const sceneId = (i: number): string => ulid(50 + i);
  const lookId = (i: number, v: number): string => ulid(60 + i * 10 + v);

  const nodes: NodeRow[] = [
    node(IDEA_NODE_ID, 'idea', POS.idea, { idem_key: 'idea:root' }),
    node(ids.script, 'script', POS.script, { approval: 'approved', ref_id: SCRIPT_VERSION_ID }),
    node(ids.scenes, 'scenes', POS.scenes, { approval: 'approved', ref_id: SCRIPT_VERSION_ID }),
    // DL-70: the one Elements node; it reads every subject (the sheet nodes are gone, DL-71).
    node(ulid(73), 'elements', { x: 800, y: 1400 }, { idem_key: 'elements:root' }),
    ...SHOT_KEYS.map((k, i) => node(shotsNode(i), 'shots', POS[k], { ref_id: sceneId(i), state: k === 's02' ? 'working' : k === 's03' ? 'preparing' : 'ready' })),
    // Film and Video editor (A-10): the engine ensures both once a Shots node exists, ready, at the W8 columns.
    node(ulid(70), 'film', POS.film, { idem_key: 'film:root' }),
    node(ulid(71), 'editor', POS.editor, { idem_key: 'editor:root' }),
  ];

  const sheets = SHEETS.filter((s) => (SHEET_KEYS as readonly string[]).includes(s.key));
  const locationSubject = (meta: string): string | null => {
    const at = sheets.findIndex((x) => x.sheetKind === 'location' && x.name === parseMeta(meta)?.location);
    return at < 0 ? null : subjectId(at);
  };
  const scenes: ProjectSnapshot['scenes'] = SCENES.rows.map((row, i) => {
    const over = sceneOverride?.index === i ? sceneOverride : undefined;
    return {
      id: sceneId(i),
      order_key: `a${i}`,
      folder_name: row.no,
      slugline: over?.slugline ?? row.title,
      summary: over?.summary ?? row.meta,
      // The scene's location is the Ferry deck subject when its row says so (the sheet node's "Used in N scenes", A-30).
      location_subject_id: locationSubject(row.meta),
      est_duration_sec: over !== undefined ? over.seconds : rowDuration(row.meta),
      style_override: null,
      // 'generate' is the row button of an approved scene without a Shots node (canvas-nodes.md), so S04 is approved.
      approved_at: row.status === 'generate' || (typeof row.status === 'object' && row.status.label !== 'Not approved' && row.status.label !== 'In progress') ? T : null,
      shots_node_id: i < SHOT_KEYS.length ? shotsNode(i) : null,
      autopilot: null,
    };
  });

  const { subjects, looks } = sheetRows(sheets, subjectId, lookId, elementsNode);

  const rows = shotRows(
    SHOT_KEYS.map((_, i) => ({ sceneId: sceneId(i), nodeId: shotsNode(i) })),
    sheets.map((_, i) => ({ subjectId: subjectId(i), lookId: lookId(i, 0) })),
  );
  return { snapshot: { project: project(name), lastSeq: 0, nodes, scenes, subjects, looks, identities: [], ideas: [], lessons: [], sceneSubjects: [], ...rows.sections }, media: rows.media };
}

/** "12 s" -> 12, "3 takes" -> 3. */
const leadingNumber = (text: string | undefined): number => Number(/^\d+/.exec(text ?? '')?.[0] ?? 0);

interface ShotRows {
  sections: Pick<ProjectSnapshot, 'shots' | 'cards' | 'takes' | 'attempts' | 'shotsCards' | 'shotLooks'>;
  /** The placeholder of every seeded poster, by the asset id of its take. */
  media: SeedMedia;
}

/**
 * The shot cards `SHOTS` draws (canvas-data.ts), as the rows the engine would hold: the shot (prompt, duration, chain), its card
 * and, for a card past "not generated", the current take and the latest attempt, in the state its `ShotCardSpec` names. An
 * approved card has an approved, selected take; a card with no take is the empty card, or the preparing one on a Shots node
 * that is still preparing. Only the data the design draws is seeded: no undrawn shot is added (S2-T15, PLAN §3 rule 8).
 */
function shotRows(scenes: ReadonlyArray<{ sceneId: string; nodeId: string }>, locked: ReadonlyArray<{ subjectId: string; lookId: string }>): ShotRows {
  const out: ShotRows = { sections: { shots: [], cards: [], takes: [], attempts: [], shotsCards: {}, shotLooks: [] }, media: {} };
  let n = 0;
  SHOTS.forEach((node, i) => {
    const { sceneId, nodeId } = scenes[i]!;
    const cardIds: string[] = [];
    node.cards.forEach((spec, j) => {
      const serial = 1000 + n++ * 10;
      const [shotId, cardId, takeId, attemptId, assetId] = [1, 2, 3, 4, 5].map((k) => ulid(serial + k));
      const stateOf = spec.state;
      // A chained card that waits for the previous shot has no take and no attempt (W23, C11): it is derived, not stored.
      const hasTake = stateOf !== 'empty' && stateOf !== 'preparing' && stateOf !== 'waiting';
      const approved = stateOf === 'approved';
      // The reference avatars (A M H): one `shot_look` row per drawn avatar, on the first locked sheets in subject order (S4-T07, A-35).
      (spec.avatars ?? []).forEach((_, k) => {
        const use = locked[k];
        if (use !== undefined) out.sections.shotLooks.push({ id: `${shotId}:${use.subjectId}`, shot_id: shotId!, subject_id: use.subjectId, look_id: use.lookId });
      });
      out.sections.shots.push({
        id: shotId!,
        scene_id: sceneId,
        order_key: `a${j}`,
        folder_name: spec.shotId,
        duration_sec: leadingNumber(spec.duration),
        model_id: null,
        settings: {},
        spec: {},
        prompt_override: spec.prompt ?? null,
        // The reference's not-generated SH05 shows Generate although SH04 is not approved; under the wait rule it would wait, so the
        // seed leaves it unchained (A-37).
        chain_prev: spec.chained === true && stateOf !== 'empty',
        stale_chain_at: null,
        status: approved ? 'approved' : stateOf === 'ready' ? 'in_review' : stateOf === 'generating' ? 'generating' : stateOf === 'preparing' ? 'draft_spec' : 'ready_to_generate',
        approved_at: approved ? T : null,
      });
      out.sections.cards.push({
        id: cardId!,
        node_id: nodeId,
        kind: 'shot_video',
        look_id: null,
        shot_id: shotId!,
        selected_take_id: approved ? takeId! : null,
        current_take_id: hasTake ? takeId! : null,
        take_count: hasTake ? leadingNumber(spec.takes) || 1 : 0,
      });
      cardIds.push(cardId!);
      if (!hasTake) return;
      const done = stateOf === 'approved' || stateOf === 'ready';
      const attemptState = (stateOf === 'approved' ? 'ready' : stateOf) as ProjectSnapshot['attempts'][number]['state'];
      out.sections.takes.push({
        id: takeId!,
        card_id: cardId!,
        number: 1,
        variant_index: 0,
        kind: spec.quality === 'Final' ? 'final' : 'draft',
        parent_take_id: null,
        model_id: null,
        provider: null,
        status: attemptState,
        output_asset_id: done ? assetId! : null,
        approved_at: approved ? T : null,
        created_at: T,
        finished_at: done ? T : null,
      });
      out.sections.attempts.push({
        id: attemptId!,
        take_id: takeId!,
        number: 1,
        trigger: 'user',
        state: attemptState,
        pause_reason: null,
        auto_retry_count: 0,
        next_retry_at: null,
        created_at: T,
        submitted_at: stateOf === 'generating' ? T : null,
        finished_at: done ? T : null,
      });
      if (done && spec.poster !== undefined) out.media[assetId!] = { kind: 'poster', color: spec.poster.color, shade: spec.poster.shade };
    });
    out.sections.shotsCards[nodeId] = cardIds;
  });
  return out;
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

/** The scene a seed focuses (its panel is the screen's gated content): the Scenes row index and the static panel data. */
interface Focus {
  index: number;
  data: SceneData;
}

/** "1:05 estimated", "3 characters", "Open water" (a scene panel's facts, scene-data.ts) -> the same parts as a row's meta. */
const parseFacts = (facts: readonly string[]): { characters: number; location: string; seconds: number } | null => {
  const [est, chars, place] = facts;
  const t = /^(\d+):(\d{2}) estimated$/.exec(est ?? '');
  const c = /^(\d+) characters?$/.exec(chars ?? '');
  return t === null || c === null || place === undefined ? null : { characters: Number(c[1]), location: place, seconds: Number(t[1]) * 60 + Number(t[2]) };
};

/**
 * The `scene.detail` answer of every seeded scene, from the reference rows (status label, "3 characters · Ferry deck · 1:12").
 * The scene given as `review` also carries the scene-review panel content (scene-data.ts SCENE_REVIEW); the others list no
 * characters, props or text, because the reference draws none for them. Asset ids are fixed ULIDs of locked sheets.
 */
function sceneDetails(snapshot: ProjectSnapshot, review?: Focus): Record<string, SceneDetailResult> {
  const use = (a: SceneAssetData, n: number): SceneDetailResult['characters'][number] => ({
    subjectId: ulid(200 + n),
    name: a.name,
    lookUsed: { lookId: ulid(300 + n), name: a.look, lockedAssetId: ulid(400 + n), previewAssetId: ulid(400 + n) },
  });
  return Object.fromEntries(
    snapshot.scenes.map((scene, i) => {
      const row = SCENES.rows[i]!;
      const isReview = review?.index === i;
      // The focused scene's facts come from its panel (the gated part); a row's own meta stays the reference row text.
      const meta = isReview ? parseFacts(review.data.facts) : parseMeta(row.meta);
      const label = typeof row.status === 'object' ? row.status.label : 'Approved';
      const detail: SceneDetailResult = {
        id: scene.id,
        number: i + 1,
        name: scene.slugline,
        status: STATUS_OF[label] ?? 'approved',
        scriptVersionId: SCRIPT_VERSION_ID,
        slugline: scene.slugline,
        estDurationSec: scene.est_duration_sec,
        characterCount: meta?.characters ?? 0,
        location: meta === null ? null : { subjectId: ulid(250 + i), name: meta.location, lookUsed: isReview ? use(review.data.locationAndProps[0]!, 5).lookUsed : null },
        summary: scene.summary,
        text: isReview ? review.data.sceneText.map((r) => r.text).join('') : null,
        characters: isReview ? review.data.characters.map((c, n) => use(c, n)) : [],
        props: isReview ? review.data.locationAndProps.slice(1).map((p, n) => use(p, 6 + n)) : [],
        filmLook: NO_FILM_LOOK,
        approved: scene.approved_at !== null,
        shotsNodeId: scene.shots_node_id,
      };
      return [scene.id, detail];
    }),
  );
}

/** The scene-review scene (S05) is the fifth reference row; scene-approved's S04 the fourth. */
const REVIEW_INDEX = 4;
const APPROVED_INDEX = 3;

const pipelineSeed = (selection?: Selection, focus?: Focus, ui?: LiveSeed['ui']): LiveSeed => {
  const { snapshot, media: shotMedia } = pipelineSnapshot(
    'The Last Ferry',
    focus === undefined ? undefined : { index: focus.index, slugline: focus.data.slugline, summary: focus.data.summary, seconds: parseFacts(focus.data.facts)?.seconds ?? null },
  );
  const details = sceneDetails(snapshot, focus);
  const media: SeedMedia = { ...shotMedia, ...(focus === undefined ? {} : reviewMedia(details[snapshot.scenes[focus.index]!.id]!, focus.data)) };
  // The focused scene's reference exchanges (S4-T06) in the stored shape, and its draft through `ui` (the draft lives in the store).
  const focusId = focus === undefined ? undefined : snapshot.scenes[focus.index]!.id;
  const edits =
    focus === undefined || focusId === undefined || focus.data.exchanges.length === 0
      ? undefined
      : { [focusId]: { edits: focus.data.exchanges.map((x) => ({ editId: ulid(300 + REVIEW_INDEX), request: x.request, reply: x.reply, changed: [...x.changed], undone: false })) } };
  const seedUi: LiveSeed['ui'] | undefined =
    focus !== undefined && focusId !== undefined && focus.data.draft !== '' ? { ...ui, sceneEditDraft: { sceneId: focusId, text: focus.data.draft } } : ui;
  return {
    snapshot,
    ...STATUS_BAR,
    scriptVersions,
    ideas: { [IDEA_NODE_ID]: IDEA_CONTENT },
    sceneDetails: details,
    media,
    ...(edits !== undefined ? { sceneEdits: edits } : {}),
    // The generating card's "0:42" (canvas-node-spec.html): 42 s after the attempt's `submitted_at` (= T).
    clock: T + 42_000,
    ...(selection !== undefined ? { selection } : {}),
    ...(seedUi !== undefined ? { ui: seedUi } : {}),
  };
};

/** DL-91: the last scene (S06) carries a 120-character slugline, so the Scenes list's no-sideways-scroll rule is checked on a live seed. */
const LONG_SLUGLINE = `EXT. ${'THE LONG HARBOUR PROMENADE AT THE VERY END OF THE LAST FERRY ROUTE '.repeat(2)}`.slice(0, 120);
function longTitleSeed(base: LiveSeed): LiveSeed {
  const scenes = base.snapshot.scenes.map((s, i, all) => (i === all.length - 1 ? { ...s, slugline: LONG_SLUGLINE } : s));
  return { ...base, snapshot: { ...base.snapshot, scenes } };
}

/** S17-T05: the film carries a brief, so the Film node's Edit brief opens it prefilled. */
export const SEED_BRIEF: NonNullable<ProjectSnapshot['project']['brief']> = {
  description: 'Two strangers on the last ferry.',
  type: 'drama',
  style: 'cinematic_realism',
  aspectRatio: '16:9',
  tone: ['warm'],
  length: 'short',
};
/** S18-T06: the template guide a new film gets (state basic): the six headings of DL-97 (4). */
export const SEED_GUIDE_MARKDOWN = [
  '# Film guide',
  ...['Film', 'Visual style', 'Writing scripts', 'Prompting characters', 'Prompting scenes and shots', 'Do not'].flatMap((h) => [`## ${h}`, `Template text for ${h.toLowerCase()}.`]),
  '',
].join('\n');
function briefSeed(base: LiveSeed): LiveSeed {
  return { ...base, guide: { markdown: SEED_GUIDE_MARKDOWN, rev: 1, source: 'template', state: 'basic' }, snapshot: { ...base.snapshot, project: { ...base.snapshot.project, brief: SEED_BRIEF } } };
}

/** U6-T05: answers for the node dialogs and the shot inspector's Next prompt, so a live-seeded canvas shows content instead of "fixture stub: no seed for …" (A-U6-1). Fixture copy only. */
/** DL-134: the Editor view, nothing selected. */
function withEditorView(base: LiveSeed): LiveSeed {
  const rest = { ...base };
  delete rest.selection;
  return { ...rest, ui: { ...base.ui, view: 'editor' } };
}

/** E1-T02b: what `buildAssembledProject` would store (A-E1-4): a 2.000 s clip per shot with a selected take and poster, scene then shot order, one marker per scene. */
function assembledEditorProject(base: LiveSeed, opts: { placeholders: boolean } = { placeholders: false }): EditorProject {
  const project = emptyEditorProject();
  const frame = TICKS_PER_SECOND / 24;
  const clipTicks = 2 * TICKS_PER_SECOND;
  const pad = (n: number, w: number): string => String(n).padStart(w, '0');
  const snap = base.snapshot;
  let t = 0;
  [...snap.scenes]
    .sort((a, b) => (a.order_key < b.order_key ? -1 : a.order_key > b.order_key ? 1 : 0))
    .forEach((scene, si) => {
      const shots = snap.shots.filter((sh) => sh.scene_id === scene.id).sort((a, b) => (a.order_key < b.order_key ? -1 : 1));
      shots.forEach((shot, shotIndex) => {
        const card = snap.cards.find((c) => c.shot_id === shot.id && c.kind === 'shot_video' && c.selected_take_id !== null);
        const take = card === undefined ? undefined : snap.takes.find((x) => x.id === card.selected_take_id);
        const assetId = take?.output_asset_id ?? null;
        const ready = card !== undefined && take !== undefined && assetId !== null && base.media?.[assetId]?.kind === 'poster';
        if (!ready && !opts.placeholders) return;
        if (!project.markers.some((m) => m.sceneId === scene.id)) project.markers.push({ id: `scene-${scene.id}`, time: t, label: `S${pad(si + 1, 2)} · ${scene.slugline ?? 'Untitled scene'}`, sceneId: scene.id });
        if (!ready) {
          // E2-T02: a "generating" slot of the shot's duration (A-E2-1) for a shot without a ready take.
          const slotTicks = shot.duration_sec > 0 ? Math.max(frame, Math.round((shot.duration_sec * TICKS_PER_SECOND) / frame) * frame) : clipTicks; // a seeded shot may carry no duration: use the clip length
          project.tracks.main.elements.push({ type: 'placeholder', id: `clip-${shot.id}`, name: `S${pad(si + 1, 3)}_SH${pad(shotIndex + 1, 2)}`, startTime: t, duration: slotTicks, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', shotId: shot.id, sceneId: scene.id });
          t += slotTicks;
          return;
        }
        project.tracks.main.elements.push({ type: 'video', id: `clip-${shot.id}`, name: `S${pad(si + 1, 3)}_SH${pad(shotIndex + 1, 2)}_T${pad(take.number, 2)}`, startTime: t, duration: clipTicks, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto', assetId, source: { shotId: shot.id, cardId: card.id, takeId: take.id, assetId } });
        t += Math.max(frame, clipTicks);
      });
    });
  return project;
}

/** E1-T02b: the Editor view over the full pipeline; the first `editor.assemble` stores `editorAssembled`. */
function editorFilmSeed(base: LiveSeed): LiveSeed {
  return { ...withEditorView(base), editorAssembled: assembledEditorProject(base) };
}

/** E5-T02c (A-E5-11): `editor-film` plus the track "Audio 1" with one `audio` element "Tone" (asset `audio-fixture`, 0–2 s). */
function editorAudioSeed(base: LiveSeed): LiveSeed {
  const project = structuredClone(base.editorAssembled);
  if (project === undefined) throw new Error('live seed: editor-audio needs the assembled project');
  project.tracks.audio = [
    {
      id: 'audio-1',
      name: 'Audio 1',
      muted: false,
      hidden: false,
      elements: [{ id: 'audio-tone', name: 'Tone', type: 'audio', assetId: 'audio-fixture', startTime: 0, duration: 2 * TICKS_PER_SECOND, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user', muted: false }],
    },
  ];
  return { ...base, editorAssembled: project };
}

/** E5-T03b: `editor-audio` with the stored summary of `audio-fixture`: 100 × 128 (the A-E5-11 tone, `round(0.501 × 255)`), then 100 × 0. */
function editorAudioCachedSeed(base: LiveSeed): LiveSeed {
  const peaks = [...Array.from({ length: 100 }, () => 128), ...Array.from({ length: 100 }, () => 0)];
  return { ...editorAudioSeed(base), editorWaveforms: { 'audio-fixture': { version: 1, bucketsPerSecond: 100, durationMs: 2000, peaks } } };
}

/**
 * E6-T01d: `editor-film` plus the overlay track "Overlay 1" over the first 2 s: a red rectangle (x -600), a star sticker, a "Title" text (y 400)
 * and an image (`img-fixture`, rotated 15, opacity 0.8). The fixture resolver answers `img-fixture` with a generated PNG.
 */
function editorOverlaysSeed(base: LiveSeed): LiveSeed {
  const project = structuredClone(base.editorAssembled);
  if (project === undefined) throw new Error('live seed: editor-overlays needs the assembled project');
  const el = { startTime: 0, duration: 2 * TICKS_PER_SECOND, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' as const };
  const at = (x: number, y: number, rotate = 0) => ({ x, y, scaleX: 1, scaleY: 1, rotate });
  project.tracks.overlay = [
    {
      id: 'overlay-1',
      name: 'Overlay 1',
      muted: false,
      hidden: false,
      elements: [
        { ...el, id: 'ov-graphic', name: 'Rectangle', type: 'graphic', definitionId: 'rectangle', params: { fill: hexColor(0xff0000) }, transform: at(-600, 0) },
        { ...el, id: 'ov-sticker', name: 'Star', type: 'sticker', stickerId: 'shapes:star', transform: at(0, 0) },
        { ...el, id: 'ov-text', name: 'Title', type: 'text', content: 'Title', transform: at(0, 400) },
        { ...el, id: 'ov-image', name: 'Image', type: 'image', assetId: 'img-fixture', transform: at(0, 0, 15), opacity: 0.8 },
      ],
    },
  ];
  return { ...base, editorAssembled: project };
}

/**
 * E8-T02b: `editor-film` plus the overlay track "Captions" with `caption-1` "Hello there," (0.2–0.9 s) and `caption-2` "welcome to the film." (0.9–1.6 s)
 * in the E8-T02a default style, at the bottom of the 1080 p reference stage (y 451: 54 px margin, one 70 px line). Written out, not laid out: the seed loads without a canvas.
 */
function editorCaptionedSeed(base: LiveSeed): LiveSeed {
  const project = structuredClone(base.editorAssembled);
  if (project === undefined) throw new Error('live seed: editor-captioned needs the assembled project');
  const at = (s: number) => snapToFrame(Math.round(s * TICKS_PER_SECOND), 24);
  const caption = (n: number, content: string, from: number, to: number) => ({
    type: 'text' as const,
    id: `caption-${n}`,
    name: `Caption ${n}`,
    startTime: at(from),
    duration: at(to) - at(from),
    trimStart: 0,
    trimEnd: 0,
    hidden: false,
    origin: 'user' as const,
    content,
    style: resolveCaptionStyle(),
    transform: { x: 0, y: 451, scaleX: 1, scaleY: 1, rotate: 0 },
    opacity: 1,
  });
  project.tracks.overlay = [{ id: 'captions-1', name: 'Captions', muted: false, hidden: false, elements: [caption(1, 'Hello there,', 0.2, 0.9), caption(2, 'welcome to the film.', 0.9, 1.6)] }];
  return { ...base, editorAssembled: project };
}

/** E7-T02c: `editor-overlays` plus a Blur 30 effect on the red rectangle and the film background `{type: 'blur', intensity: 10}`; E7-T03b: an ellipse mask (feather 0) on the image overlay; E7-T04b: opacity keys 0 → 1 over the first second on the text overlay. */
function editorEffectsSeed(base: LiveSeed): LiveSeed {
  const project = structuredClone(base.editorAssembled);
  if (project === undefined) throw new Error('live seed: editor-effects needs the assembled project');
  const rect = project.tracks.overlay.flatMap((t) => t.elements).find((e) => e.id === 'ov-graphic');
  if (rect?.type !== 'graphic') throw new Error('live seed: editor-effects needs the rectangle');
  rect.effects = [{ id: 'blur-1', type: 'blur', params: { intensity: 30 }, enabled: true }];
  const image = project.tracks.overlay.flatMap((t) => t.elements).find((e) => e.id === 'ov-image');
  if (image?.type !== 'image') throw new Error('live seed: editor-effects needs the image');
  image.masks = [buildDefaultMask('ellipse', 'mask-1')];
  // E7-T04b: the "Title" text fades in over its first second (opacity keys 0 → 1, linear).
  const title = project.tracks.overlay.flatMap((t) => t.elements).find((e) => e.id === 'ov-text');
  if (title?.type !== 'text') throw new Error('live seed: editor-effects needs the text overlay');
  title.animations = { opacity: { keys: [{ id: 'op-0', time: 0, value: 0, segmentToNext: 'linear', tangentMode: 'auto' }, { id: 'op-1', time: TICKS_PER_SECOND, value: 1, segmentToNext: 'linear', tangentMode: 'auto' }] } };
  project.background = { type: 'blur', intensity: 10 };
  return { ...base, editorAssembled: project };
}

/**
 * E4-T04: `editor-film` on the render path. The fixture server cannot decode the placeholder media, so the clips are hidden and the main
 * track is muted: the renderer then has nothing to open and the recorded render calls run from `open` to `finish`.
 */
function editorRenderSeed(base: LiveSeed): LiveSeed {
  const project = structuredClone(base.editorAssembled);
  if (project === undefined) throw new Error('live seed: editor-export-render needs the assembled project');
  project.tracks.main.muted = true;
  for (const e of project.tracks.main.elements) e.hidden = true;
  // One graphic (no media to decode) keeps the timeline drawable, so the toolbar Export stays enabled (A-E4-1, E4-F01).
  project.tracks.overlay = [{ id: 'overlay-1', name: 'Overlay 1', muted: false, hidden: false, elements: [{ id: 'ov-graphic', name: 'Rectangle', type: 'graphic', definitionId: 'rectangle', params: { fill: hexColor(0xff0000) }, transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 }, startTime: 0, duration: 2 * TICKS_PER_SECOND, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' }] }];
  return { ...base, editorAssembled: project, editorExportPath: 'render' };
}

/**
 * E2-T02: `editor-film` with "generating" slots. The second shot's card loses its selected take and has one `generating` take, so one
 * "Generating…" slot sits between two clips; a shot that never had a selected take is a "No ready take" slot.
 */
function editorGeneratingSeed(base: LiveSeed): LiveSeed {
  const snap = base.snapshot;
  const sceneOrder = [...snap.scenes].sort((a, b) => (a.order_key < b.order_key ? -1 : 1));
  const ordered = sceneOrder.flatMap((sc) => snap.shots.filter((sh) => sh.scene_id === sc.id).sort((a, b) => (a.order_key < b.order_key ? -1 : 1)));
  const second = ordered[1];
  const card = second === undefined ? undefined : snap.cards.find((c) => c.shot_id === second.id && c.kind === 'shot_video');
  if (card === undefined) throw new Error('live seed: editor-generating needs a second shot with a video card');
  const takes = snap.takes.map((t) => (t.id === card.selected_take_id ? { ...t, status: 'generating' as const, output_asset_id: null, finished_at: null } : t));
  const cards = snap.cards.map((c) => (c.id === card.id ? { ...c, selected_take_id: null } : c));
  const next: LiveSeed = { ...base, snapshot: { ...snap, cards, takes } };
  return { ...withEditorView(next), editorAssembled: assembledEditorProject(next, { placeholders: true }) };
}

/**
 * E2-T03b: `editor-generating` plus two engine steps. Step 1 makes the "Generating…" slot's take ready and selected (the slot becomes a clip of the
 * same duration); step 2 does the same for the next slot, reusing that asset (A-E2-10). Every step keeps the timeline length.
 */
function editorSyncSeed(base: LiveSeed): LiveSeed {
  const generating = editorGeneratingSeed(base);
  const els = generating.editorAssembled!.tracks.main.elements;
  const slots = els.filter((e) => e.type === 'placeholder');
  const first = slots[0];
  const second = slots[1];
  if (first?.type !== 'placeholder' || second?.type !== 'placeholder') throw new Error('live seed: editor-sync needs two slots');
  const snap = base.snapshot;
  const card = snap.cards.find((c) => c.shot_id === first.shotId && c.kind === 'shot_video');
  const take = card === undefined ? undefined : snap.takes.find((t) => t.id === card.selected_take_id);
  const assetId = take?.output_asset_id ?? null;
  if (card === undefined || take === undefined || assetId === null) throw new Error('live seed: editor-sync needs the first slot shot to have a ready take in the base');
  const clipFor = (slot: typeof first, name: string): EditorProject['tracks']['main']['elements'][number] => ({
    type: 'video', id: slot.id, name, startTime: slot.startTime, duration: slot.duration, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto', assetId, source: { shotId: slot.shotId, cardId: card.id, takeId: take.id, assetId },
  });
  const swap = (project: EditorProject, slot: typeof first, name: string): EditorProject => ({
    ...project,
    tracks: { ...project.tracks, main: { ...project.tracks.main, elements: project.tracks.main.elements.map((e) => (e.id === slot.id ? clipFor(slot, name) : e)) } },
  });
  const events = [
    { type: 'take.upserted', entityId: take.id, data: { status: 'ready', output_asset_id: assetId } },
    { type: 'asset.updated', entityId: assetId, data: { state: 'ready' } },
    { type: 'card.upserted', entityId: card.id, data: { selected_take_id: take.id } },
  ];
  const name1 = `${first.name}_T01`;
  const name2 = `${second.name}_T01`;
  const project1 = swap(generating.editorAssembled!, first, name1);
  const project2 = swap(project1, second, name2);
  return { ...generating, editorSyncSteps: [{ events, project: project1 }, { events: [{ type: 'shot.upserted', entityId: second.shotId, data: {} }], project: project2 }] };
}

/**
 * E2-T04: `editor-film` with clips 2 and 3 edited (`origin:'user'`, clip 2 trimmed). One swap offer for clip 2, one remove offer for clip 3;
 * accepting the swap stores a project whose clip 2 carries the new take name; a rebuild replaces clip 2 and removes clip 3 (A-E2-11).
 */
function editorOffersSeed(base: LiveSeed): LiveSeed {
  const film = editorFilmSeed(base);
  const start = film.editorAssembled!;
  const els = start.tracks.main.elements;
  const two = els[1];
  const three = els[2];
  if (two?.type !== 'video' || three?.type !== 'video') throw new Error('live seed: editor-offers needs three video clips');
  const edited = (e: typeof two, extra: Partial<typeof two> = {}): typeof two => ({ ...e, origin: 'user', ...extra });
  const withEls = (list: typeof els): EditorProject => ({ ...start, tracks: { ...start.tracks, main: { ...start.tracks.main, elements: list } } });
  const trimmed = edited(two, { trimStart: TICKS_PER_SECOND / 4 });
  const editedProject = withEls(els.map((e) => (e.id === two.id ? trimmed : e.id === three.id ? edited(three) : e)));
  const newName = `${two.name.replace(/_T\d+$/, '')}_T02`;
  const accepted = withEls(editedProject.tracks.main.elements.map((e) => (e.id === two.id ? { ...trimmed, name: newName } : e)));
  const rebuilt = withEls(els.map((e) => (e.id === two.id ? { ...e, name: `${newName}` } : e)).filter((e) => e.id !== three.id));
  return {
    ...film,
    editor: { project: editedProject, rev: 1, fps: 24 },
    editorOffers: [
      { id: `swap-${two.id}`, kind: 'swap', elementId: two.id, name: two.name, newName },
      { id: `remove-${three.id}`, kind: 'remove', elementId: three.id, name: three.name, newName: null },
    ],
    editorAccepted: { [`swap-${two.id}`]: accepted },
    editorRebuild: {
      changes: [
        { kind: 'replace', elementId: two.id, name: two.name },
        { kind: 'remove', elementId: three.id, name: three.name },
      ],
      project: rebuilt,
    },
  };
}

/** The Script panel open on the Script node (`ulid(10)`), view mode. */
function withScriptPanel(base: LiveSeed): LiveSeed {
  return { ...base, ui: { ...base.ui, scriptPanel: { nodeId: ulid(10), versionId: null, mode: 'view' } } };
}

/** A-U13-6: the Script panel on an unapproved v2 (v1 approved, v2 edited), with one review that has problems in two areas. */
function withScriptPanelDraft(base: LiveSeed): LiveSeed {
  const v1 = base.scriptVersions[0]!;
  const lines = v1.text!.split('\n');
  lines[lines.length - 1] = `${lines[lines.length - 1]!} A gull cries once.`;
  const v2: ScriptVersionEntry = { id: ulid(3), version: 2, source: 'edited', sha256: '1'.repeat(64), createdAt: T, approvedAt: null, text: lines.join('\n') };
  const longProblem = 'The crossing stalls in the middle: three scenes in a row restate that the ferry is late and nobody acts on it, so the audience learns the same fact again and again while the stakes stay flat and the lead character never makes a choice that costs anything.';
  return {
    ...withScriptPanel(base),
    scriptVersions: [v1, v2],
    snapshot: { ...base.snapshot, nodes: base.snapshot.nodes.map((n) => (n.id === ulid(10) ? { ...n, approval: 'none' } : n)) },
    scriptLastReview: {
      runId: ulid(9731),
      finishedAt: T,
      review: {
        summary: 'The story holds together; the middle drags and one character is thin.',
        problems: [
          { area: 'pacing', sceneNumber: null, problem: longProblem, suggestion: 'Cut one of the repeated delay scenes and give the lead a costly choice.', severity: 'major' },
          { area: 'character', sceneNumber: 1, problem: 'Mara is only described by her coat.', suggestion: 'Give her one want in the opening scene.', severity: 'minor' },
          { area: 'pacing', sceneNumber: 2, problem: 'The dock scene repeats the first.', suggestion: 'Merge the two dock scenes.', severity: 'minor' },
        ],
      },
    },
  };
}

function dialogSeed(base: LiveSeed): LiveSeed {
  const shotId = base.snapshot.cards.find((c) => c.id === selectedShotCardId())?.shot_id;
  if (shotId == null) throw new Error('live seed: the selected card has no shot');
  const styleAssets = [ulid(9701), ulid(9702)];
  const media: SeedMedia = { ...base.media, [styleAssets[0]!]: { kind: 'sheet', image: SCENE_REVIEW.characters[0]!.image }, [styleAssets[1]!]: { kind: 'sheet', image: SCENE_REVIEW.locationAndProps[0]!.image } };
  const structures = [
    { name: 'Three acts', outline: 'Boarding, the crossing, the landing.', reason: 'Fits a single crossing.' },
    { name: 'Single take', outline: 'One unbroken ride.', reason: 'Strong but hard to cover.' },
    { name: 'Reverse', outline: 'Start at the landing and look back.', reason: 'Gives away the ending.' },
  ];
  const treatment: NonNullable<QueryMap['treatment.get']['result']> = {
    source: 'llm',
    updatedAt: T,
    treatment: {
      structures,
      chosenIndex: 0,
      chosenReason: 'Three acts keep the crossing readable for a short film.',
      logline: 'Two strangers share the last ferry and one honest conversation.',
      subject: 'Ali and Nadia',
      goal: 'Reach the far shore before the last light.',
      openingQuestion: 'Will they speak before the ferry lands?',
      arc: { setup: 'Ali boards with a ticket that is not his.', turn: 'Nadia notices and says nothing.', ending: 'They part with the truth between them.' },
      endingAnswer: 'They speak, once, at the rail.',
      benchmark: { learn: 'The patience of a single held two-shot.', avoid: 'Explaining the ticket in dialogue.' },
      shotList: [
        { shot: 'Wide of the ferry deck at dusk', reason: 'Sets the place.', beatIndex: 0 },
        { shot: 'Close on the ticket in Ali\'s hand', reason: 'Plants the secret.', beatIndex: 1 },
      ],
      beats: [
        { kind: 'hook', atSec: 0, text: 'The ferry horn sounds over an empty deck.' },
        { kind: 'turn', atSec: 40, text: 'Nadia sees the name on the ticket.' },
        { kind: 'ending', atSec: 90, text: 'The ramp lowers and they walk apart.' },
      ],
    },
  };
  return {
    ...base,
    media,
    promptPreviews: {
      [shotId]: {
        source: 'override',
        prompt: 'Medium shot of Ali at the ferry rail, wind in his coat, a slow push-in as the horn sounds.',
        formatted: 'Medium shot. Ali at the ferry rail, wind in his coat. Slow push-in. Dusk light, cinematic realism.',
        negative: null,
        truncatedFields: [],
        chars: 91,
        maxChars: 2000,
        modelId: 'seedance-2.5',
        lint: [{ code: 'vague_word', severity: 'warn', message: '"cinematic" is vague; name the light or lens instead.', match: 'cinematic' }],
      },
    },
    filmContext: { markdown: ['# The Last Ferry', '', 'Two strangers share the last ferry of the night.', '', '## Look', 'Dusk light, cold blues against warm deck lamps.', '', '## Rules', '- Keep Ali in the navy coat.', '- No dialogue before the crossing.', ''].join('\n'), rev: 1, source: 'llm' },
    preferences: {
      videoType: 'short_film',
      profile: {
        id: 'short_film',
        label: 'Short film',
        inputs: [],
        defaultLengthSec: 180,
        defaultAspectRatio: '16:9',
        structureOptions: ['Three acts', 'Single take'],
        shotRules: ['Cover every scene with a wide and a close.'],
        soundRules: ['Keep ambience under dialogue.'],
        pacing: { avgShotSec: 4 },
        checks: ['coverage'],
        skills: [],
      },
      fields: [
        { key: 'lengthSec', label: 'Length (seconds)', type: 'number', why: 'The film length the beats are checked against.', value: 180, source: 'default' },
        { key: 'aspectRatio', label: 'Aspect ratio', type: 'choice', why: 'The frame every shot is made in.', value: '16:9', source: 'default' },
      ],
      custom: [],
      benchmark: null,
      stylePolicy: { inAssetImages: true, inVideoPrompts: true },
      styleLock: null,
    },
    styleCandidates: { assets: styleAssets.map((id, i) => ({ id, createdAt: T + i * 60_000, width: 1920, height: 1080 })) },
    creditsLedger: {
      entries: [
        { key: 'model:seedance-2.5', stored: true, id: ulid(9711), kind: 'model', name: 'Seedance 2.5', source: 'BytePlus', licence: 'Commercial use allowed', ownership: 'generated', assetId: null, modelId: 'seedance-2.5', cleared: true, note: null },
        { key: 'music:harbour-theme', stored: true, id: ulid(9712), kind: 'music', name: 'Harbour theme', source: 'Stock library', licence: null, ownership: 'third_party', assetId: null, modelId: null, cleared: false, note: 'Licence to be confirmed' },
      ],
      flags: [{ code: 'licence_missing', key: 'music:harbour-theme', message: 'Harbour theme has no licence recorded.' }],
    },
    directorLastReview: {
      runId: ulid(9721),
      finishedAt: T,
      review: {
        summary: 'The film reads clearly; two areas need a fix before export.',
        fixes: [
          { area: 'shots', target: { kind: 'film', id: null }, problem: 'The crossing has no wide establishing shot.', fix: 'Add a wide of the ferry deck before the first close.', severity: 'major' },
          { area: 'sound', target: { kind: 'film', id: null }, problem: 'Ambience drops out between scenes.', fix: 'Carry the engine hum across the cuts.', severity: 'minor' },
        ],
      },
    },
    treatment,
    directorStory: { findings: [{ code: 'no_hook', message: 'The first ten seconds do not raise a question.' }] },
    treatmentDiffer: { compared: 1, findings: [{ code: 'similar_logline', against: { kind: 'example' }, score: 0.42, message: 'The logline resembles the example treatment.' }] },
  };
}

/** The `canvas-full-pipeline` seed with the video catalog (Seedance and Kling usable, Hailuo not) and the waiting SH04 set to the unusable Hailuo (DL-93, A-93). */
function videoModelSeed(base: LiveSeed): LiveSeed {
  const catalog = homeCatalog();
  const hailuo = 'hailuo-02';
  // The waiting SH04 (the card with no take), not the approved SH04 of the first scene.
  const waiting = new Set(base.snapshot.cards.filter((c) => c.current_take_id === null).map((c) => c.shot_id));
  const shots = base.snapshot.shots.map((s) => (s.folder_name === 'SH04' && waiting.has(s.id) ? { ...s, model_id: hailuo } : s));

  return {
    ...base,
    snapshot: { ...base.snapshot, shots },
    catalog: { ...catalog, availability: catalog.availability.map((a) => (a.modelId === hailuo ? { ...a, available: false } : a)) },
  };
}

/**
 * The placeholder of every locked sheet the focused scene's panel shows (five: three characters, the location, one prop),
 * by the asset id its look uses, from the reference placeholders (scene-data.ts). PLAN §3 rule 8.
 */
function reviewMedia(detail: SceneDetailResult, data: SceneData): SeedMedia {
  const looks = [...detail.characters.map((c) => c.lookUsed), detail.location?.lookUsed ?? null, ...detail.props.map((p) => p.lookUsed)];
  const images = [...data.characters, ...data.locationAndProps].map((a) => a.image);
  const media: SeedMedia = {};
  looks.forEach((look, n) => {
    if (look?.lockedAssetId != null) media[look.lockedAssetId] = { kind: 'sheet', image: images[n]! };
  });
  return media;
}

/**
 * canvas-node-spec (S2-T17): the six sheet-section nodes of the reference in reference order (Ali, the ticket, the ferry deck,
 * then Nadia, Lantern, Customs), each at the flow position of its reference box origin (regions/canvas-node-spec.txt). No Script,
 * Scenes or Shots node and no node-state specimen: the spec sheet's other sections are not seeded (PLAN §3 rule 4 exception).
 */
const NODE_SPEC_SHEETS: ReadonlyArray<SheetSpec & { at: { x: number; y: number } }> = [
  ...(['ali', 'ticket', 'ferryDeck'] as const).map((k, i) => ({ ...SHEETS.find((s) => s.key === k)!, at: [{ x: 48, y: 725 }, { x: 360, y: 725 }, { x: 672, y: 725 }][i]! })),
  ...EMPTY_SHEETS.map((s, i) => ({ ...s, at: [{ x: 48, y: 1119 }, { x: 360, y: 1119 }, { x: 672, y: 1119 }][i]! })),
];

/** The card id `shotRows` gives the SHOTS card flagged `selected` (S02 SH02), counting cards in SHOTS order. */
function selectedShotCardId(): string {
  let n = 0;
  for (const node of SHOTS) {
    for (const spec of node.cards) {
      if (spec.selected === true) return ulid(1000 + n * 10 + 2);
      n++;
    }
  }
  throw new Error('live seed: no selected SHOTS card');
}

/** The take `shotRows` gives the selected card (S02 SH02): the card id plus one. */
const selectedShotTakeId = (): string => ulid(Number(selectedShotCardId().slice(5)) + 1);
export const REPORT_IMAGE_TAKE_ID = ulid(9001);
export const REPORT_IMAGE_ASSET_ID = ulid(9002);
/** S20-T08: a revised take of the report-issue video take (parent = that take; it is the card's current take, so Restore is offered on the parent). */
export const REVISED_VIDEO_TAKE_ID = ulid(9201);
/** S21-T07 (DL-100): one proposed and one approved lesson; the revised video take's run was given the approved one. */
export const SEED_LESSON_IDS = { proposed: ulid(9301), approved: ulid(9302) } as const;
export const REPORT_ISSUE_IDS = { one: ulid(9101), two: ulid(9102), three: ulid(9103) } as const;

/** S20-T07: the pipeline with take details for a ready video take and a ready studio image take, the stubbed analysis and the estimate. */
function reportIssueSeed(withRevised = false): LiveSeed {
  const base = pipelineSeed();
  const videoTakeId = selectedShotTakeId();
  const videoTake = base.snapshot.takes.find((t) => t.id === videoTakeId);
  if (videoTake === undefined || videoTake.output_asset_id === null) throw new Error('live seed: the selected shot has no ready take');
  const detail = (id: string, cardId: string, assetId: string, kind: 'video' | 'image'): QueryMap['take.detail']['result'] => ({
    take: { id, cardId, number: 1, kind: 'draft', modelId: 'seedance-2.5', provider: 'byteplus', status: 'ready', createdAt: T, finishedAt: T, approvedAt: null },
    request: { prompt: kind === 'video' ? 'Ali walks along the ferry deck at dusk.' : 'A ferry deck at dusk, wide.', durationSec: kind === 'video' ? 5 : null, settings: {} },
    media: { assetId, kind, hasProxy: false },
    usage: null,
    file: { displayPath: 'The Last Ferry/media/take-1' },
    attempts: [],
    lessonsUsed: id === videoTakeId ? [{ id: SEED_LESSON_IDS.approved, text: "Keep Ali's jacket the same color in every shot.", scope: 'film' }] : [],
  });
  const issue = (id: string, takeId: string, cardKind: string, category: 'character_inconsistency' | 'composition' | 'visual_artifact', description: string, likelyCause: 'prompt' | 'random'): QueryMap['take.issues']['result']['issues'][number] => ({
    id, takeId, cardKind, modelId: 'seedance-2.5', subjectIds: [], category, severity: 'medium', description, fixInstruction: `Fix: ${description}`, likelyCause,
    source: 'user', note: 'Ali looks different', pin: null, resolvedByTakeId: null, lessonId: null, createdAt: T,
  });
  const revised = { ...videoTake, id: REVISED_VIDEO_TAKE_ID, number: 2, parent_take_id: videoTakeId };
  const lesson = (id: string, status: 'proposed' | 'approved', text: string, evidenceCount: number, lastAppliedAt: number | null): QueryMap['lessons.list']['result']['lessons'][number] => ({
    id, text, status, category: 'character_inconsistency', scopeKind: 'film', scopeId: null, modelId: null, cardKind: null, evidenceCount, appliedCount: lastAppliedAt === null ? 0 : 1, regressCount: 0, createdAt: T, updatedAt: T, lastAppliedAt,
  });
  // A-U4-T05-1: the Film node counts lessons from the snapshot, so the same two lessons are snapshot rows too.
  const lessonRows = [
    { id: SEED_LESSON_IDS.proposed, status: 'proposed' as const, text: 'Keep the ferry railing steady between frames.', ev: 2, last: null },
    { id: SEED_LESSON_IDS.approved, status: 'approved' as const, text: "Keep Ali's jacket the same color in every shot.", ev: 3, last: T },
  ].map((l) => ({
    id: l.id, take_id: null, text: l.text, status: l.status, category: 'character_inconsistency' as const, scope_kind: 'film' as const, scope_id: null, model_id: null, card_kind: null,
    evidence_count: l.ev, applied_count: l.last === null ? 0 : 1, regress_count: 0, created_at: T, updated_at: T, last_applied_at: l.last,
  }));
  const revisedDetail = detail(REVISED_VIDEO_TAKE_ID, videoTake.card_id, videoTake.output_asset_id, 'video');
  const withChild = (snapshot: LiveSeed['snapshot']): LiveSeed['snapshot'] =>
    withRevised
      ? { ...snapshot, takes: [...snapshot.takes, revised], cards: snapshot.cards.map((c) => (c.id === videoTake.card_id ? { ...c, current_take_id: REVISED_VIDEO_TAKE_ID, take_count: 2 } : c)) }
      : snapshot;
  return {
    ...base,
    snapshot: { ...withChild(base.snapshot), lessons: lessonRows },
    takeDetails: {
      ...(withRevised ? { [REVISED_VIDEO_TAKE_ID]: { ...revisedDetail, take: { ...revisedDetail.take, number: 2 } } } : {}),
      [videoTakeId]: detail(videoTakeId, videoTake.card_id, videoTake.output_asset_id, 'video'),
      [REPORT_IMAGE_TAKE_ID]: detail(REPORT_IMAGE_TAKE_ID, ulid(9003), REPORT_IMAGE_ASSET_ID, 'image'),
    },
    takeIssues: {
      [videoTakeId]: [
        issue(REPORT_ISSUE_IDS.one, videoTakeId, 'shot_video', 'character_inconsistency', "Ali's jacket changes color", 'prompt'),
        issue(REPORT_ISSUE_IDS.two, videoTakeId, 'shot_video', 'visual_artifact', 'A flicker on the railing', 'random'),
      ],
      [REPORT_IMAGE_TAKE_ID]: [issue(REPORT_ISSUE_IDS.three, REPORT_IMAGE_TAKE_ID, 'studio', 'composition', 'The horizon is tilted', 'prompt')],
    },
    reviseEstimate: { credits: 12, usd: 0.6, modelId: 'seedance-2.5' },
    lessons: [
      lesson(SEED_LESSON_IDS.proposed, 'proposed', 'Keep the ferry railing steady between frames.', 2, null),
      lesson(SEED_LESSON_IDS.approved, 'approved', "Keep Ali's jacket the same color in every shot.", 3, T),
    ],
  };
}

const nodeSpecSeed = (): LiveSeed => {
  const elementsNode = (): string => ulid(73);
  const subjectId = (i: number): string => ulid(30 + i);
  const lookId = (i: number, v: number): string => ulid(60 + i * 10 + v);
  // DL-71: the six subjects are cards of one Elements node; the panel carries what the sheet nodes drew.
  const nodes = [node(elementsNode(), 'elements', { x: 48, y: 725 }, { idem_key: 'elements:root' })];
  const rows = sheetRows(NODE_SPEC_SHEETS, subjectId, lookId, elementsNode);
  return {
    snapshot: { project: project('The Last Ferry'), lastSeq: 0, nodes, scenes: [], identities: [], ideas: [], lessons: [], shots: [], cards: [], takes: [], attempts: [], shotsCards: {}, shotLooks: [], sceneSubjects: [], ...rows },
    ...STATUS_BAR,
    scriptVersions,
  };
};

/** C6/W4: the pipeline with S02's Shots node interrupted and S03's failed (the node keeps its cards; Retry is in the footer). Not a reference screen. */
function retrySeed(): LiveSeed {
  const base = pipelineSeed();
  const state = (id: string): 'interrupted' | 'failed' | undefined => (id === ulid(41) ? 'interrupted' : id === ulid(42) ? 'failed' : undefined);
  const nodes = base.snapshot.nodes.map((n) => (n.type === 'shots' && state(n.id) !== undefined ? { ...n, state: state(n.id)! } : n));
  return { ...base, snapshot: { ...base.snapshot, nodes } };
}

const HOME_PROJECTS: NonNullable<LiveSeed['projects']> = [
  ['Card Film', { approved: 0, total: 10 }],
  ['The Last Ferry', { approved: 17, total: 50 }],
  ['Product Spot 30s', { approved: 10, total: 10 }],
].map(([name, progress], i) => ({
  id: ulid(100 + i),
  name: name as string,
  absPath: `/fixture/projects/${i}`,
  lastOpenedAt: null,
  thumbnailRel: null,
  progress: progress as { approved: number; total: number },
  pausedReason: null,
  missing: false,
}));

/** The composer's `catalog.models` (S5-T11b): home-spec.html's five models, all available; only Seedance has option specs (the reference's chips). Manifest fields beyond what the composer reads are left out (the stub client does not parse results). */
function homeCatalog(): CatalogModelsResult {
  const PROVIDER: Record<string, string> = { BytePlus: 'byteplus', Kling: 'kling', MiniMax: 'minimax', Google: 'google' };
  const RES: Record<string, string[]> = { 'seedance-2.5': ['720p', '1080p'], 'seedream-4.0': ['4K'], 'kling-3.0': ['1080p'], 'hailuo-02': ['1080p'], 'nano-banana': ['2K'] };
  const MAX_S: Record<string, number> = { 'seedance-2.5': 15, 'kling-3.0': 10, 'hailuo-02': 10 };
  const models = HOME_A_MODELS.map((m) => ({
    id: m.id,
    provider: PROVIDER[m.provider]!,
    displayName: m.name,
    modality: m.type,
    capabilities: {
      durations: MAX_S[m.id] === undefined ? null : { min: 4, max: MAX_S[m.id]!, auto: false },
      resolutions: RES[m.id]!,
      refs: { images: m.limits.image ?? 0, videos: m.limits.video ?? 0, audios: m.limits.audio ?? 0 },
      frames: m.frames,
      nativeAudio: 'none',
      draft: { kind: 'none' },
    },
    params: [
      { key: 'resolution', type: 'enum', label: 'Resolution', default: '720p', providerField: 'resolution', options: ['480p', '720p', '1080p'].map((v) => ({ value: v, label: v })) },
      { key: 'fps', type: 'int', label: 'Frame rate', default: 24, min: 12, max: 60, providerField: 'fps' },
      { key: 'audio', type: 'bool', label: 'Audio', default: true, providerField: 'audio' },
      { key: 'negative', type: 'string', label: 'Negative prompt', default: '', providerField: 'negative_prompt' },
      { key: 'guidance', type: 'number', label: 'Guidance', default: 1.5, min: 0, max: 10, step: 0.5, group: 'advanced', providerField: 'guidance' },
    ],
    rules: [],
  }));
  const seedance: CatalogModelsResult['optionSpecs'][string] = [
    { key: 'aspect', type: 'enum', label: 'Aspect', default: '16:9', options: [{ value: '16:9', label: '16:9' }, { value: '9:16', label: '9:16' }, { value: '1:1', label: '1:1' }] },
    { key: 'duration', type: 'int', label: 'Duration', default: 10, options: [5, 10, 15].map((v) => ({ value: v, label: `${v} s` })) },
    { key: 'resolution', type: 'enum', label: 'Resolution', default: '720p', options: ['480p', '720p', '1080p'].map((v) => ({ value: v, label: v })) },
    { key: 'audio', type: 'bool', label: 'Audio', default: true },
  ];
  return {
    models: models as unknown as CatalogModelsResult['models'],
    availability: HOME_A_MODELS.map((m) => ({ modelId: m.id, provider: PROVIDER[m.provider]!, available: true })),
    optionSpecs: { 'seedance-2.5': seedance },
  };
}

/** The ready studio image (g6, index 5) the S20-T11 report spec reports on. */
export const STUDIO_REPORT_TAKE_ID = ulid(2005);

/** home-a-history (S5-T11a): the Home screen, its 12 reference generations as `studio.history` rows (newest first, 2 min apart, the first "Just now"). */
function homeHistorySeed(): LiveSeed {
  const clock = T + 3 * 24 * 3_600_000;
  // The reference's relative times, in minutes before the clock.
  const AGE = [0, 1, 1, 2, 12, 25, 31, 40, 60, 120, 180, 1500];
  const media: SeedMedia = {};
  const studioHistory = HOME_A_HISTORY.map((g, i): NonNullable<LiveSeed['studioHistory']>[number] => {
    const poster = g.poster === undefined ? null : ulid(3000 + i);
    if (poster !== null && g.poster !== undefined) media[poster] = { kind: 'poster', color: g.poster, shade: POSTER_SHADE };
    return {
      takeId: ulid(2000 + i),
      submissionId: ulid(2500 + i),
      modality: g.type,
      modelId: g.meta,
      // The history has no Refining row (that is a submission step before an attempt): the reference's refining card seeds as waiting.
      status: g.state === 'refining' ? 'waiting' : g.state,
      providerStatus: null,
      favorite: g.favorite === true,
      posterAssetId: poster,
      outputAssetId: poster,
      promptHead: g.prompt,
      createdAt: clock - AGE[i]! * 60_000,
    };
  });
  const base = nodeSpecSeed();
  return {
    ...base,
    snapshot: { ...base.snapshot, nodes: [], subjects: [], looks: [] },
    running: 2,
    clock,
    media,
    projects: HOME_PROJECTS,
    studioHistory,
    studioTotal: HOME_A_TOTAL,
    catalog: homeCatalog(),
    // DL-99 (S20-T11): the issue Claude "finds" on the ready studio image (g6), and the Regenerate estimate.
    takeIssues: {
      [STUDIO_REPORT_TAKE_ID]: [
        {
          id: ulid(9201), takeId: STUDIO_REPORT_TAKE_ID, cardKind: 'studio', modelId: 'nano-banana', subjectIds: [], category: 'composition', severity: 'medium',
          description: 'The horizon is tilted', fixInstruction: 'Fix: the horizon is tilted', likelyCause: 'prompt', source: 'user', note: 'Horizon is crooked',
          pin: null, resolvedByTakeId: null, lessonId: null, createdAt: clock,
        },
      ],
    },
    reviseEstimate: { credits: 4, usd: 0.2, modelId: 'nano-banana' },
  };
}

/** home-a-empty (S5-T15, H16): the Home screen with no generations, so the how-it-works state shows; the projects and status bar match home-a-history. */
function homeEmptySeed(): LiveSeed {
  return { ...homeHistorySeed(), media: {}, studioHistory: [], studioTotal: 0 };
}

/** The pipeline with no props: the Elements node hides the Props section (DL-70). Not a reference screen. */
function noPropsSeed(): LiveSeed {
  const base = pipelineSeed();
  const props = new Set(base.snapshot.subjects.filter((s) => s.kind === 'prop').map((s) => s.id));
  const subjects = base.snapshot.subjects.filter((s) => !props.has(s.id));
  const looks = base.snapshot.looks.filter((l) => !props.has(l.subject_id));
  const shotLooks = base.snapshot.shotLooks.filter((l) => !props.has(l.subject_id));
  return { ...base, snapshot: { ...base.snapshot, subjects, looks, shotLooks } };
}

/**
 * The pipeline plus Daniel, a character with a `default` look, an unused "Look 2" and a "Look 3" a shot uses (DL-80, S9-T06):
 * Remove look succeeds on Look 2 and is refused on Look 3. Not a reference screen.
 */
function danielSeed(): LiveSeed {
  const base = pipelineSeed();
  const subjectId = ulid(90);
  const look = (n: number, name: string, slug: string): ProjectSnapshot['looks'][number] => ({
    id: ulid(91 + n), subject_id: subjectId, name, slug, description: '', locked_sheet_asset_id: null, locked_at: null, voice_ref_asset_id: null, derived_from_look_id: null, panel_crops: null, variant_kind: null,
  });
  const elements = base.snapshot.nodes.find((n) => n.type === 'elements')!;
  const shot = base.snapshot.shots[0]!;
  return {
    ...base,
    snapshot: {
      ...base.snapshot,
      subjects: [...base.snapshot.subjects, { id: subjectId, kind: 'character', name: 'Daniel', slug: 'daniel', fields: {}, node_id: elements.id }],
      looks: [...base.snapshot.looks, look(0, 'default', 'default'), look(1, 'Look 2', 'look-2'), look(2, 'Look 3', 'look-3')],
      shotLooks: [...base.snapshot.shotLooks, { id: `${shot.id}:${subjectId}`, shot_id: shot.id, subject_id: subjectId, look_id: ulid(93) }],
    },
  };
}

/**
 * The pipeline plus Sarah, a character with "Variant 1" (no sheet yet) and "Variant 2" (a ready sheet), on the Elements node
 * (DL-84, S12-T03): two sections, the Elements card shows Variant 2's sheet. Not a reference screen.
 */
function sarahSeed(): LiveSeed {
  const base = pipelineSeed();
  const subjectId = ulid(95);
  const look = (n: number): ProjectSnapshot['looks'][number] => ({
    id: ulid(96 + n), subject_id: subjectId, name: `Variant ${n + 1}`, slug: `variant-${n + 1}`, description: '', locked_sheet_asset_id: null, locked_at: null, voice_ref_asset_id: null, derived_from_look_id: null, panel_crops: null, variant_kind: null,
  });
  const elements = base.snapshot.nodes.find((n) => n.type === 'elements')!;
  const [cardId, takeId, attemptId, assetId] = [ulid(980), ulid(981), ulid(982), ulid(983)];
  // DL-89: scene S03 uses Sarah (Variant 2, ready sheet not locked: the row shows that sheet) and Ben (no sheet: the placeholder).
  const s03 = base.snapshot.scenes[2]!;
  const s03Detail: SceneDetailResult = {
    ...base.sceneDetails![s03.id]!,
    characterCount: 2,
    characters: [
      { subjectId, name: 'Sarah', lookUsed: { lookId: look(1).id, name: 'Variant 2', lockedAssetId: null, previewAssetId: assetId } },
      { subjectId: ulid(94), name: 'Ben', lookUsed: null },
    ],
  };
  return {
    ...base,
    catalog: homeCatalog(),
    sceneDetails: { ...base.sceneDetails, [s03.id]: s03Detail },
    selection: { kind: 'scene', id: s03.id },
    snapshot: {
      ...base.snapshot,
      subjects: [...base.snapshot.subjects, { id: subjectId, kind: 'character', name: 'Sarah', slug: 'sarah', fields: {}, node_id: elements.id }],
      looks: [...base.snapshot.looks, look(0), look(1)],
      cards: [...base.snapshot.cards, { id: cardId, node_id: elements.id, kind: 'sheet', look_id: look(1).id, shot_id: null, selected_take_id: takeId, current_take_id: takeId, take_count: 1 }],
      takes: [...base.snapshot.takes, { id: takeId, card_id: cardId, number: 1, variant_index: 0, kind: 'standard', parent_take_id: null, model_id: null, provider: null, status: 'ready', output_asset_id: assetId, approved_at: null, created_at: T, finished_at: T }],
      attempts: [...base.snapshot.attempts, { id: attemptId, take_id: takeId, number: 1, trigger: 'user', state: 'ready', pause_reason: null, auto_retry_count: 0, next_retry_at: null, created_at: T, submitted_at: null, finished_at: T }],
    },
    media: { ...base.media, [assetId]: { kind: 'sheet', image: SCENE_REVIEW.characters[0]!.image } },
  };
}

/**
 * The pipeline plus Tess, a character whose "Variant 1" is locked on its first version (v01) with a second ready version (v02),
 * used by the first shot (DL-98, S19-T06): Use this version on v02 is refused as in use and lists that shot. Not a reference screen.
 */
function tessSeed(): LiveSeed {
  const base = pipelineSeed();
  const subjectId = ulid(88);
  const lookId = ulid(87);
  const elements = base.snapshot.nodes.find((n) => n.type === 'elements')!;
  const [cardId, take1, take2, att1, att2, asset1, asset2] = [ulid(970), ulid(971), ulid(972), ulid(973), ulid(974), ulid(975), ulid(976)];
  const shot = base.snapshot.shots[0]!;
  const take = (id: string, number: number, asset: string): ProjectSnapshot['takes'][number] => ({
    id, card_id: cardId, number, variant_index: 0, kind: 'standard', parent_take_id: null, model_id: 'seedream-4.0', provider: 'byteplus', status: 'ready', output_asset_id: asset, approved_at: null, created_at: T, finished_at: T,
  });
  const attempt = (id: string, takeId: string): ProjectSnapshot['attempts'][number] => ({ id, take_id: takeId, number: 1, trigger: 'user', state: 'ready', pause_reason: null, auto_retry_count: 0, next_retry_at: null, created_at: T, submitted_at: null, finished_at: T });
  return {
    ...base,
    snapshot: {
      ...base.snapshot,
      subjects: [...base.snapshot.subjects, { id: subjectId, kind: 'character', name: 'Tess', slug: 'tess', fields: {}, node_id: elements.id }],
      looks: [...base.snapshot.looks, { id: lookId, subject_id: subjectId, name: 'Variant 1', slug: 'variant-1', description: '', locked_sheet_asset_id: asset1, locked_at: T, voice_ref_asset_id: null, derived_from_look_id: null, panel_crops: null, variant_kind: null }],
      cards: [...base.snapshot.cards, { id: cardId, node_id: elements.id, kind: 'sheet', look_id: lookId, shot_id: null, selected_take_id: take1, current_take_id: take2, take_count: 2 }],
      takes: [...base.snapshot.takes, take(take1, 1, asset1), take(take2, 2, asset2)],
      attempts: [...base.snapshot.attempts, attempt(att1, take1), attempt(att2, take2)],
      shotLooks: [...base.snapshot.shotLooks, { id: `${shot.id}:${subjectId}`, shot_id: shot.id, subject_id: subjectId, look_id: lookId }],
    },
    media: { ...base.media, [asset1]: { kind: 'sheet', image: SCENE_REVIEW.characters[0]!.image }, [asset2]: { kind: 'sheet', image: SCENE_REVIEW.characters[1]!.image } },
  };
}

/**
 * The pipeline plus Maya, a character whose look and personality the extraction inferred (DL-86, S12-T05): the Details tab shows
 * "Inferred from the script" under them; role is from the script and the rest are empty. Not a reference screen.
 */
function mayaSeed(): LiveSeed {
  const base = pipelineSeed();
  const elements = base.snapshot.nodes.find((n) => n.type === 'elements')!;
  const fields: ProjectSnapshot['subjects'][number]['fields'] = {
    role: { value: 'Ferry pilot', source: 'script', missing: false },
    ageRange: { value: null, source: 'script', missing: true },
    look: { value: 'Weathered navy coat, salt-grey hair', source: 'inferred', missing: false },
    personality: { value: 'Dry-humoured and guarded', source: 'inferred', missing: false },
    voiceDescription: { value: null, source: 'script', missing: true },
  };
  return {
    ...base,
    snapshot: {
      ...base.snapshot,
      subjects: [...base.snapshot.subjects, { id: ulid(99), kind: 'character', name: 'Maya', slug: 'maya', fields, node_id: elements.id }],
    },
  };
}

/** Seeds by fixture name; the scene seed puts the scene-review scene (S05) into the Scenes node and selects it. */
/** U8-T05 (A-U8-T05-1): the pipeline plus two cuts on the selected shot, so the inspector's Cuts section shows on a fixture. */
function shotCutsSeed(): LiveSeed {
  const base = pipelineSeed({ kind: 'card', id: selectedShotCardId() });
  const shotId = base.snapshot.cards.find((c) => c.id === selectedShotCardId())?.shot_id;
  if (shotId == null) throw new Error('live seed: the selected card has no shot');
  const cut = (ord: number, startSec: number, endSec: number, framing: 'MS' | 'CU', action: string) => ({ ord, startSec, endSec, framing, angle: null, move: null, action, dialogue: null, refs: [] });
  return { ...base, shotCuts: { [shotId]: { cuts: [cut(1, 0, 2, 'MS', 'Ali walks to the rail.'), cut(2, 2, 5, 'CU', 'He looks back at the dock.')] } } };
}

/** SA2-T02 (DL-131 (3)): SH03 of S02 carries two lint issues and a stale chain; `fails` makes `shot.fixIssues` answer an error. */
function fixIssuesSeed(fails: boolean, override?: { proposal: string; refuses?: string }): LiveSeed {
  const shot = pipelineSeed().snapshot.shots.filter((s) => s.folder_name === 'SH03')[1];
  if (shot === undefined) throw new Error('live seed: no S02 SH03');
  const base = pipelineSeed({ kind: 'card', id: pipelineSeed().snapshot.cards.find((c) => c.shot_id === shot.id)!.id });
  const lint = (word: string, code: string) => ({ ruleId: `lint.${code}`, severity: 'warn' as const, message: `"${word}" is vague; say what is seen.` });
  const issues = [lint('cool', 'vague_word'), lint('nice', 'vague_word')];
  const lintItem = (i: PreflightIssueDto) => ({ code: 'vague_word' as const, severity: 'warn' as const, message: i.message, match: i.message.split('"')[1] ?? '' });
  const promptPreviews: NonNullable<LiveSeed['promptPreviews']> = {
    [shot.id]: { source: 'override' as const, prompt: 'A cool, nice crossing.', formatted: 'A cool, nice crossing.', negative: null, truncatedFields: [], chars: 22, maxChars: 2000, modelId: 'seedance-2.5', lint: issues.map(lintItem) },
  };
  return {
    ...base,
    snapshot: { ...base.snapshot, shots: base.snapshot.shots.map((s) => (s.id === shot.id ? { ...s, stale_chain_at: T } : s)) },
    shotIssues: { [shot.id]: issues },
    promptPreviews,
    shotFixFails: fails,
    ...(override === undefined ? {} : { shotOverrideProposal: override.proposal, ...(override.refuses === undefined ? {} : { shotUpdateRefuses: override.refuses }) }),
  };
}

/** The card id of the card `shotRows` numbers for `SHOTS[node].cards[index]`. */
function cardIdAt(node: number, index: number): string {
  const before = SHOTS.slice(0, node).reduce((sum, nd) => sum + nd.cards.length, 0) + index;
  return ulid(1000 + before * 10 + 2);
}

/**
 * SA1-T02 (A-SA1-T02-1): the not-generated card of S02 (no take) selected, so the inspector's Prompt is empty. `withSpec` gives its shot a
 * spec, so the Prompt says "No take yet…" and offers no button; without one the Prompt and the Next prompt offer "Write prompt".
 * The stub's `shot.writePrompts` fills the spec and the preview (a `?fail=writePrompts` query makes it fail).
 */
function writePromptSeed(withSpec: boolean): LiveSeed {
  const base = pipelineSeed({ kind: 'card', id: cardIdAt(1, 4) });
  const shotId = base.snapshot.cards.find((c) => c.id === cardIdAt(1, 4))?.shot_id;
  if (shotId == null) throw new Error('live seed: the not-generated card has no shot');
  const shots = base.snapshot.shots.map((r) => (r.id === shotId ? { ...r, spec: withSpec ? { subjectAction: 'Ali walks to the rail.' } : {} } : r));
  const prompt = withSpec ? 'Medium shot. Ali walks to the rail.' : '';
  return {
    ...base,
    snapshot: { ...base.snapshot, shots },
    promptPreviews: { [shotId]: { source: 'formatted', prompt, formatted: prompt, negative: null, truncatedFields: [], chars: prompt.length, maxChars: 2000, modelId: 'seedance-2.5', lint: [] } },
  };
}

export const LIVE_SEEDS: Record<string, LiveSeed> = {
  'shot-fix-issues': fixIssuesSeed(false),
  'shot-fix-issues-fails': fixIssuesSeed(true),
  'shot-fix-override': fixIssuesSeed(false, { proposal: 'A cool, nice crossing at dusk.' }),
  'shot-fix-override-refused': fixIssuesSeed(false, { proposal: 'A cool, nice crossing at dusk.', refuses: 'multi_cut: this shot has cuts; edit the cuts instead' }),
  'shot-write-prompt': writePromptSeed(false),
  'shot-write-prompt-spec': writePromptSeed(true),
  'shot-cuts': shotCutsSeed(),
  'node-retry': retrySeed(),
  'report-issue': reportIssueSeed(),
  'compare-takes': reportIssueSeed(true),
  'elements-no-props': noPropsSeed(),
  'elements-daniel': danielSeed(),
  'elements-sarah': sarahSeed(),
  'elements-maya': mayaSeed(),
  'elements-tess': tessSeed(),
  'home-a-history': homeHistorySeed(),
  'home-a-empty': homeEmptySeed(),
  // The catalog answers the Generate sheet dialog's model choice (DL-85, S12-T04).
  'canvas-node-spec': { ...nodeSpecSeed(), catalog: homeCatalog() },
  // The reference selects SH02 of S02 (a ready card, `selected: true` in canvas-data.ts): its card id as `shotRows` numbers it.
  // DL-93: the video model chip. Hailuo 02 has no usable key; SH04 (waiting) was set to it, SH05 (not generated) has no model.
  'canvas-full-pipeline': dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() }))))),
  // DL-134: the Editor view, empty (the stub answers an empty editor project); no selection.
  'editor-empty': withEditorView(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))),
  // E1-T02b: the Editor view over the full pipeline: the first open assembles the approved shots.
  'editor-film': editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))),
  // E6-T01d: `editor-film` plus an overlay track (graphic, sticker, text, image).
  'editor-audio': editorAudioSeed(editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() }))))))),
  // E5-T05b: `editor-film` with a Freesound key saved.
  'editor-sounds': { ...editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))), providers: [...STATUS_BAR.providers, FREESOUND_PROVIDER_ROW] },
  'editor-audio-cached': editorAudioCachedSeed(editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() }))))))),
  'editor-effects': editorEffectsSeed(editorOverlaysSeed(editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))))),
  // E8-T01d: `editor-film` with the Small transcription model ready.
  'editor-captions': { ...editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))), transcribeModels: { 'whisper-small': 'ready' } },
  // E8-T02b: `editor-film` with two captions on a "Captions" track.
  'editor-captioned': editorCaptionedSeed(editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() }))))))),
  'editor-overlays': editorOverlaysSeed(editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() }))))))),
  // E4-T04: the editor export dialog. `render` answers the render path, `hold` never finishes (Cancel), `fail` ends in a delivery failure.
  'editor-export': { ...editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))), editorExportPath: 'fast' },
  'editor-export-render': editorRenderSeed(editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() }))))))),
  'editor-export-hold': { ...editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))), editorExportOutcome: 'hold' },
  'editor-export-fail': { ...editorFilmSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))), editorExportOutcome: 'delivery-failed' },
  'editor-generating': editorGeneratingSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))),
  // E2-T03b: `editor-generating` plus two engine steps the spec releases with `__kineFixtureEditorStep()`.
  'editor-sync': editorSyncSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))),
  // E2-T04: `editor-film` with edited clips, two offers (swap, remove) and a rebuild diff.
  'editor-offers': editorOffersSeed(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))),
  // A-U13-6: the same screen with the Script panel open on the Script node (DL-133 (2)).
  'script-panel': withScriptPanel(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))),
  'script-panel-draft': withScriptPanelDraft(dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() })))))),
  // A-U12-5: the same seed; its view pans to the Film settings node left of Idea.
  'canvas-film-settings': dialogSeed(briefSeed(longTitleSeed(videoModelSeed(pipelineSeed({ kind: 'card', id: selectedShotCardId() }))))),
  // The reference selects a shot in S02, so the inspector frame is open (its content comes in S4).
  'canvas-app-view': dialogSeed(pipelineSeed({ kind: 'node', id: ulid(41) })),
  // The reference has the S05 panel open: a `scene` selection opens the right slot's scene panel (R1).
  'scene-review': pipelineSeed({ kind: 'scene', id: ulid(50 + REVIEW_INDEX) }, { index: REVIEW_INDEX, data: SCENE_REVIEW }),
  // The same screen with the approve confirmation open over it (R3): S05 selected, `ui.approveSceneId` = S05.
  'scene-approve-confirm': pipelineSeed({ kind: 'scene', id: ulid(50 + REVIEW_INDEX) }, { index: REVIEW_INDEX, data: SCENE_REVIEW }, { approveSceneId: ulid(50 + REVIEW_INDEX) }),
  // S04 approved and selected (W19, R4): the lock note and an enabled Generate videos in the panel.
  'scene-approved': pipelineSeed({ kind: 'scene', id: ulid(50 + APPROVED_INDEX) }, { index: APPROVED_INDEX, data: SCENE_APPROVED }),
};
