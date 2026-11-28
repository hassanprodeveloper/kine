// Static canvas content of reference/canvas-full-pipeline.html (and the video card states of canvas-node-spec.html).
// Placeholder poster and thumbnail colours are fixture data: each line carries its kine-allow.
import type { BadgeSpec } from '../canvas/design/Badge';
import type { Point } from '../canvas/design/Edge';
import type { FilmNodeViewProps } from '../canvas/design/FilmNodeView';
import type { IdeaNodeProps } from '../canvas/design/IdeaNode';
import type { NodeKind, NodePosition } from '../canvas/design/NodeFrame';
import type { ScenesNodeViewProps } from '../canvas/design/ScenesNodeView';
import type { ScriptNodeViewProps } from '../canvas/design/ScriptNodeView';
import type { SheetNodeViewProps } from '../canvas/design/SheetNodeView';
import type { ShotCardSpec, ShotsNodeViewProps } from '../canvas/design/ShotsNodeView';
import type { VideoCardProps } from '../canvas/design/VideoCard';

const READY: BadgeSpec = { tone: 'success', icon: 'check', label: 'Ready' };
const APPROVED: BadgeSpec = { tone: 'success', icon: 'lock', label: 'Approved' };
const ALL_APPROVED: BadgeSpec = { tone: 'success', icon: 'check', label: 'All approved' };
const IN_PROGRESS: BadgeSpec = { tone: 'brand', icon: 'loader', label: 'In progress' };
const NOT_APPROVED: BadgeSpec = { tone: 'neutral', icon: 'clock', label: 'Not approved' };

export const WIDTHS: Record<NodeKind, number> = { idea: 300, script: 340, sheet: 280, scenes: 360, shots: 828, film: 440, editor: 300 };

export const POS = {
  idea: { x: 0, y: 0 },
  script: { x: 380, y: 0 },
  ali: { x: 800, y: 150, height: 310 },
  mara: { x: 800, y: 484, height: 250 },
  ferryDeck: { x: 800, y: 758, height: 300 },
  ticket: { x: 800, y: 1082, height: 262 },
  scenes: { x: 1160, y: 0 },
  s01: { x: 1640, y: 0, height: 320 },
  s02: { x: 1640, y: 382, height: 320 },
  s03: { x: 1640, y: 764, height: 320 },
  film: { x: 2568, y: 0 },
  editor: { x: 3108, y: 0 },
} satisfies Record<string, NodePosition>;

export type NodeId = keyof typeof POS;

const KIND_OF: Record<NodeId, NodeKind> = {
  idea: 'idea', script: 'script', ali: 'sheet', mara: 'sheet', ferryDeck: 'sheet', ticket: 'sheet', scenes: 'scenes',
  s01: 'shots', s02: 'shots', s03: 'shots', film: 'film', editor: 'editor',
};

/** Ports sit 22px from the node top; a Scenes row port sits on its 52px row under the 45px header. */
const outPort = (id: NodeId, row?: number): Point => ({
  x: POS[id].x + WIDTHS[KIND_OF[id]],
  y: POS[id].y + (row === undefined ? 22 : 45 + 26 + 52 * row),
});
const inPort = (id: NodeId): Point => ({ x: POS[id].x, y: POS[id].y + 22 });

export interface EdgeSpec {
  id: string;
  source: NodeId;
  target: NodeId;
  from: Point;
  to: Point;
  active?: boolean;
  dashed?: boolean;
}

const edge = (source: NodeId, target: NodeId, extra: { row?: number; active?: boolean; dashed?: boolean } = {}): EdgeSpec => ({
  id: `${source}-${target}`,
  source,
  target,
  from: outPort(source, extra.row),
  to: inPort(target),
  ...(extra.active === true ? { active: true } : {}),
  ...(extra.dashed === true ? { dashed: true } : {}),
});

/** In reference order. The S02 row → S02 Shots edge touches a running node. */
export const EDGES: readonly EdgeSpec[] = [
  edge('script', 'ali'),
  edge('script', 'mara'),
  edge('script', 'ferryDeck'),
  edge('script', 'ticket'),
  edge('idea', 'script'),
  edge('script', 'scenes'),
  edge('scenes', 's01', { row: 0 }),
  edge('s01', 'film'),
  edge('scenes', 's02', { row: 1, active: true }),
  edge('s02', 'film'),
  edge('scenes', 's03', { row: 2 }),
  edge('s03', 'film'),
  edge('film', 'editor', { dashed: true }),
];

export const IDEA: Omit<IdeaNodeProps, 'position'> = {
  badge: READY,
  logline: 'A ferry pilot on her last crossing must decide whether to carry a passenger who knows why the harbour is closing.',
  structure: '3 acts · 9 beats',
  chips: ['Drama', 'Quiet', '24 min', 'Adults'],
};

export const SCRIPT: Omit<ScriptNodeViewProps, 'position'> = {
  badge: APPROVED,
  preview: [
    { text: 'INT. FERRY DECK - DAWN', strong: true },
    { text: '\n\nAli grips the rail. Harbour lights\nthin out behind her.\n\n' },
    { text: 'MARA', strong: true },
    { text: '\nYou never said you were leaving.' },
  ],
  counts: ['64 scenes', '6 characters', '14 locations'],
  locked: true,
};

type Sheet = Omit<SheetNodeViewProps, 'position'> & { key: 'ali' | 'mara' | 'ferryDeck' | 'ticket' };

export const SHEETS: readonly Sheet[] = [
  {
    key: 'ali',
    sheetKind: 'character',
    name: 'Ali',
    badge: { tone: 'success', icon: 'lock', label: 'Locked' },
    media: { type: 'placeholder' },
    variants: [{ label: 'Jacket', selected: true }, { label: 'Suit' }],
    // Verified for Seedance: shield-check glyph has no SCREEN-MAP key.
    lines: [
      { icon: null, text: 'Verified for Seedance', tone: 'success' },
      { icon: 'mic', text: 'Voice reference · 0:08' },
    ],
  },
  {
    key: 'mara',
    sheetKind: 'character',
    name: 'Mara',
    badge: { tone: 'brand', icon: 'loader', label: 'Generating' },
    media: { type: 'generating', label: 'Generating character sheet', progress: 45 },
    variants: [{ label: 'Coat', selected: true }],
    lines: [],
  },
  {
    key: 'ferryDeck',
    sheetKind: 'location',
    name: 'Ferry deck',
    badge: READY,
    media: { type: 'placeholder' },
    variants: [{ label: 'Dawn', selected: true }, { label: 'Night' }, { label: 'Storm' }],
    lines: [{ icon: null, text: 'Used in 11 scenes' }],
  },
  {
    key: 'ticket',
    sheetKind: 'prop',
    name: 'Ferry ticket',
    badge: READY,
    media: { type: 'placeholder' },
    variants: [{ label: 'Intact', selected: true }, { label: 'Torn' }],
    lines: [{ icon: null, text: 'Used in 3 scenes' }],
  },
];

export const SCENES: Omit<ScenesNodeViewProps, 'position'> = {
  badge: APPROVED,
  rows: [
    { id: 's01', no: 'S01', title: 'Harbour at dawn', meta: '3 characters · Ferry deck · 1:12', status: ALL_APPROVED, port: true },
    { id: 's02', no: 'S02', title: 'Harbour crossing', meta: '2 characters · Ferry deck · 0:58', status: IN_PROGRESS, port: true },
    { id: 's03', no: 'S03', title: 'Customs hall', meta: '4 characters · Customs · 1:30', status: { tone: 'success', icon: 'check', label: 'Approved' }, port: true },
    { id: 's04', no: 'S04', title: 'The last ferry', meta: '2 characters · Ferry deck · 0:44', status: 'generate', port: false },
    { id: 's05', no: 'S05', title: 'Night crossing', meta: '3 characters · Open water · 1:05', status: NOT_APPROVED, port: false },
    { id: 's06', no: 'S06', title: 'Letters unsent', meta: '1 character · Ali’s flat · 0:36', status: NOT_APPROVED, port: false },
  ],
  more: '58 more scenes',
  summary: '64 scenes · 1 of 64 all approved',
};

export const AVATARS = ['A', 'M', 'H'] as const;

export const PROMPTS = {
  wide: 'Wide on the ferry deck at dawn, Ali crosses to the rail. Handheld, 35mm, cold light.',
  close: 'Close on Mara at the gangway, breath visible, she waits without speaking.',
  over: 'Over-shoulder on Ali, harbour lights thinning behind her, slow push-in.',
  medium: 'Medium, Ali turns from the rail and faces Mara. Dialogue: “You never said.”',
} as const;

export const POSTER = {
  a: '#2f3b46', // kine-allow: ref canvas-full-pipeline.html placeholder
  b: '#463a31', // kine-allow: ref canvas-full-pipeline.html placeholder
  c: '#2d3f3a', // kine-allow: ref canvas-full-pipeline.html placeholder
  d: '#3a3347', // kine-allow: ref canvas-full-pipeline.html placeholder
  e: '#4a4033', // kine-allow: ref canvas-full-pipeline.html placeholder
  f: '#2b3440', // kine-allow: ref canvas-full-pipeline.html placeholder
  g: '#3d3b30', // kine-allow: ref canvas-full-pipeline.html placeholder
} as const;

/** The shade band over the lower 34% of every placeholder poster. */
export const POSTER_SHADE = 'rgba(0,0,0,.28)'; // kine-allow: ref canvas-full-pipeline.html placeholder

export const poster = (color: string) => ({ color, shade: POSTER_SHADE });

const approved = (shotId: string, posterColor: string, prompt: string, duration: string, takes: string, chained = false): ShotCardSpec => ({
  state: 'approved', shotId, poster: poster(posterColor), prompt, duration, takes, avatars: AVATARS, quality: 'Final', chained,
});

const preparing = (shotId: string): ShotCardSpec => ({ state: 'preparing', shotId });

type Shots = Omit<ShotsNodeViewProps, 'position'> & { key: 's01' | 's02' | 's03' };

export const SHOTS: readonly Shots[] = [
  {
    key: 's01',
    title: 'S01 · Harbour at dawn',
    sub: '8 shots · 1:32',
    badge: ALL_APPROVED,
    cards: [
      approved('SH01', POSTER.a, PROMPTS.wide, '12 s', '3 takes'),
      approved('SH02', POSTER.b, PROMPTS.close, '10 s', '2 takes'),
      approved('SH03', POSTER.c, PROMPTS.over, '14 s', '2 takes', true),
      approved('SH04', POSTER.d, PROMPTS.medium, '12 s', '3 takes'),
      approved('SH05', POSTER.e, PROMPTS.wide, '12 s', '1 take', true),
    ],
    summary: '8 of 8 approved',
    actions: { draftsDisabled: true, finalizeDisabled: true, finalizeVariant: 'secondary' },
  },
  {
    key: 's02',
    title: 'S02 · Harbour crossing',
    sub: '6 shots · 1:12',
    badge: IN_PROGRESS,
    cards: [
      approved('SH01', POSTER.f, PROMPTS.close, '12 s', '2 takes'),
      {
        state: 'ready', shotId: 'SH02', selected: true, poster: poster(POSTER.g), prompt: PROMPTS.over,
        duration: '10 s', takes: '2 takes', avatars: AVATARS, quality: 'Draft 480p',
      },
      {
        state: 'generating', shotId: 'SH03', chained: true, prompt: PROMPTS.medium, elapsed: '0:42', progress: 40,
        duration: '14 s', takes: '1 take', avatars: AVATARS, quality: 'Draft 480p',
      },
      {
        state: 'waiting', shotId: 'SH04', chained: true, prompt: PROMPTS.wide, waitingFor: 'After SH03 is approved',
        avatars: AVATARS, quality: 'Draft 480p',
      },
      { state: 'empty', shotId: 'SH05', chained: true, prompt: PROMPTS.close, avatars: AVATARS, showGenerate: true },
    ],
    summary: '1 of 6 approved',
    actions: { draftsDisabled: false, finalizeDisabled: false, finalizeVariant: 'outline' },
  },
  {
    key: 's03',
    title: 'S03 · Customs hall',
    sub: 'Splitting scene',
    badge: { tone: 'neutral', icon: 'loader', label: 'Preparing' },
    cards: [preparing('SH01'), preparing('SH02'), preparing('SH03')],
    summary: 'Claude is splitting the scene into shots',
  },
];

export const FILM: Omit<FilmNodeViewProps, 'position'> = {
  sub: '10 of 112 clips · 1:54',
  badge: IN_PROGRESS,
  rows: [
    {
      id: 's01', no: 'S01', title: 'Harbour at dawn', meta: '8 clips · 1:32',
      thumbs: [
        { type: 'clip', n: 1, color: POSTER.a },
        { type: 'clip', n: 2, color: POSTER.b },
        { type: 'clip', n: 3, color: POSTER.c },
        { type: 'clip', n: 4, color: POSTER.d },
        { type: 'clip', n: 5, color: POSTER.e },
        { type: 'more', label: '+3' },
      ],
    },
    {
      id: 's02', no: 'S02', title: 'Harbour crossing', meta: '2 of 6 ready · 0:22',
      thumbs: [{ type: 'clip', n: 1, color: POSTER.f }, { type: 'clip', n: 2, color: POSTER.g }, { type: 'pending' }, { type: 'more', label: '+3' }],
    },
    { id: 's03', no: 'S03', title: 'Customs hall', meta: 'No clips yet', thumbs: [{ type: 'gap' }] },
  ],
  more: 'S04 to S64 · 61 scenes',
};

export const STAGES: ReadonlyArray<{ x: number; y: number; label: string }> = [
  { x: 0, y: -30, label: '1 · Idea (optional)' },
  { x: 380, y: -30, label: '2 · Script' },
  { x: 800, y: 118, label: '3 · Sheets: characters, props, locations' },
  { x: 1160, y: -30, label: '4 · Scenes' },
  { x: 1640, y: -30, label: '5 · Shots, one node per scene' },
  { x: 2568, y: -30, label: '6 · Film' },
  { x: 3108, y: -30, label: '7 · Video editor (later)' },
];

export const GHOSTS: ReadonlyArray<{ x: number; y: number; width: number; label: string }> = [
  { x: 800, y: 1368, width: 280, label: '+ 12 more sheets' },
  { x: 1640, y: 1146, width: 828, label: 'S04 to S64 · 61 more scenes. Shots nodes appear when you press Generate videos.' },
];

// reference/canvas-node-spec.html

const NO_SHEET: BadgeSpec = { tone: 'neutral', icon: 'loader', label: 'No sheet' };

type Captioned<T> = T & { caption: string; text: string };

/** Empty sheets: both creation paths in the node. */
export const EMPTY_SHEETS: ReadonlyArray<Captioned<Omit<SheetNodeViewProps, 'position'>>> = [
  { sheetKind: 'character', name: 'Nadia', badge: NO_SHEET, media: { type: 'none' }, variants: [], lines: [], caption: 'Empty character', text: 'Both creation paths are in the node.' },
  { sheetKind: 'prop', name: 'Lantern', badge: NO_SHEET, media: { type: 'none' }, variants: [], lines: [], caption: 'Empty prop', text: 'Same two paths.' },
  { sheetKind: 'location', name: 'Customs', badge: NO_SHEET, media: { type: 'none' }, variants: [], lines: [], caption: 'Empty location', text: 'Same two paths.' },
];

/** Reference image tiles of the Generate panels. */
export const PANEL_REFS = [
  '#2d3f3a', // kine-allow: ref canvas-node-spec.html placeholder
  '#2b3440', // kine-allow: ref canvas-node-spec.html placeholder
] as const;

export const NODE_STATES: ReadonlyArray<{ title: string; badge: BadgeSpec; frame?: 'failed' | 'interrupted' | 'planned'; text: string }> = [
  { title: 'Preparing', badge: { tone: 'neutral', icon: 'loader', label: 'Preparing' }, text: 'Node exists and is saved. Work has not started.' },
  { title: 'Working', badge: { tone: 'brand', icon: 'loader', label: 'Working' }, text: 'Claude or a provider is running. Progress shows in the body.' },
  { title: 'Ready', badge: { tone: 'success', icon: 'check', label: 'Ready' }, text: 'Output is there and waiting for your approval.' },
  { title: 'Failed', badge: { tone: 'danger', icon: 'alert', label: 'Failed' }, frame: 'failed', text: 'Red border. Error names the provider and the next step. Retry is in the footer.' },
  { title: 'Interrupted', badge: { tone: 'warning', icon: 'alert', label: 'Interrupted' }, frame: 'interrupted', text: 'App quit or connection lost mid-step. Amber border. Retry is in the footer.' },
  { title: 'Approved / locked', badge: { tone: 'success', icon: 'lock', label: 'Locked' }, text: 'Read-only. Upstream change requires a new project version.' },
  { title: 'Planned', badge: { tone: 'neutral', icon: 'clock', label: 'Planned · v1.1' }, frame: 'planned', text: 'Dashed, no fill, controls disabled. Design placeholder only.' },
];

const DRAFT = { avatars: AVATARS, quality: 'Draft 480p' } as const;

/** Video card: every state, with its caption. */
export const CARD_STATES: ReadonlyArray<Captioned<{ card: VideoCardProps }>> = [
  { card: { state: 'preparing', shotId: 'SH01' }, caption: 'Preparing', text: 'Card is created before its job is submitted.' },
  { card: { state: 'empty', shotId: 'SH01', prompt: 'Wide on the ferry deck at dawn.', ...DRAFT }, caption: 'Not generated', text: 'Dashed. Start and end frame are optional before generating.' },
  { card: { state: 'waiting', shotId: 'SH02', prompt: 'Close on Mara at the gangway.', waitingFor: 'After SH03 is approved', ...DRAFT }, caption: 'Waiting', text: 'Chained to the previous shot. Starts after it is approved.' },
  { card: { state: 'submitting', shotId: 'SH03', prompt: 'Over-shoulder on Ali.', progress: 15, ...DRAFT }, caption: 'Submitting', text: 'Request is on its way to the provider.' },
  {
    card: { state: 'generating', shotId: 'SH03', prompt: 'Over-shoulder on Ali.', elapsed: '0:42', progress: 40, duration: '12 s', takes: '1 take', ...DRAFT },
    caption: 'Generating',
    text: 'Elapsed time. Bar is the provider estimate when it reports one.',
  },
  {
    card: { state: 'downloading', shotId: 'SH03', prompt: 'Over-shoulder on Ali.', progress: 64, duration: '12 s', takes: '1 take', ...DRAFT },
    caption: 'Downloading',
    text: 'Percent of the file received.',
  },
  {
    card: { state: 'ready', shotId: 'SH04', prompt: 'Medium, Ali turns from the rail.', poster: poster(POSTER.d), duration: '12 s', takes: '2 takes', ...DRAFT },
    caption: 'Ready',
    text: 'Draft or final take is available. Plays muted on hover.',
  },
  {
    card: { state: 'approved', shotId: 'SH04', prompt: 'Medium, Ali turns from the rail.', poster: poster(POSTER.d), duration: '12 s', takes: '3 takes', avatars: AVATARS, quality: 'Final' },
    caption: 'Approved',
    text: 'Selected take approved. Locked into the Film node.',
  },
  {
    card: { state: 'paused', shotId: 'SH05', message: 'Offline. Resumes when you reconnect.', poster: poster(POSTER.e), duration: '12 s', takes: '2 takes', ...DRAFT },
    caption: 'Paused',
    text: 'Offline or waiting on a provider. Not an error. Resumes alone.',
  },
  {
    card: { state: 'failed', shotId: 'SH05', message: 'Content filter rejected the prompt.', poster: poster(POSTER.f), duration: '12 s', takes: '1 take', avatars: AVATARS },
    caption: 'Failed',
    text: 'Needs a decision. Retry as is, or edit and regenerate.',
  },
  { card: { state: 'unknown', shotId: 'SH05', message: 'Submit not confirmed. Check status.', avatars: AVATARS }, caption: 'Unknown', text: 'Submit result not confirmed. Check status before retrying to avoid a double charge.' },
  {
    card: { state: 'ready', shotId: 'SH02', selected: true, prompt: 'Close on Mara at the gangway.', poster: poster(POSTER.g), duration: '12 s', takes: '2 takes', ...DRAFT },
    caption: 'Selected',
    text: '2px brand-mark outline. Opens its inspector.',
  },
];
