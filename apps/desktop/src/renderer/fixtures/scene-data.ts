// Static scene review content from reference/scene-review.html, scene-approve-confirm.html and scene-approved.html.
import type { StatusBarProps } from '../shell/StatusBar';
import type { SceneEditExchange, SceneTextRun } from '../scenes/design/ScenePanel';
import { REF_STATUS } from './shell-data';

/** Placeholder sheet image: an SVG viewBox, the drawn size and its shapes, filled with `--surface-hover`. */
export interface PlaceholderShape {
  kind: 'rect' | 'circle';
  x: number;
  y: number;
  w?: number;
  h?: number;
  rx?: number;
  r?: number;
}

export interface PlaceholderImage {
  viewBox: string;
  width: number;
  height: number;
  shapes: readonly PlaceholderShape[];
}

export interface SceneAssetData {
  id: string;
  name: string;
  sub: string;
  look: string;
  image: PlaceholderImage;
}

export interface SceneData {
  heading: string;
  slugline: string;
  facts: readonly string[];
  summary: string;
  sceneText: readonly SceneTextRun[];
  characters: readonly SceneAssetData[];
  locationAndProps: readonly SceneAssetData[];
  filmLook: string;
  exchanges: readonly SceneEditExchange[];
  draft: string;
}

const r = (x: number, y: number, w: number, h: number, rx: number): PlaceholderShape => ({ kind: 'rect', x, y, w, h, rx });
const c = (x: number, y: number, radius: number): PlaceholderShape => ({ kind: 'circle', x, y, r: radius });

// Character sheet (three views): reference/scene-review.html, Characters section.
const CHARACTER_SHEET: PlaceholderImage = {
  viewBox: '0 0 250 124',
  width: 150,
  height: 74,
  shapes: [r(27, 22, 36, 58, 10), r(29, 82, 14, 36, 5), r(47, 82, 14, 36, 5), c(125, 22, 11), r(107, 36, 36, 44, 10), r(109, 82, 14, 36, 5), r(127, 82, 14, 36, 5), c(205, 48, 22), r(180, 74, 50, 50, 16)],
};

const LOCATION_SHEET: PlaceholderImage = {
  viewBox: '0 0 250 140',
  width: 150,
  height: 84,
  shapes: [r(0, 70, 250, 70, 0), r(18, 34, 8, 40, 3), r(62, 34, 8, 40, 3), r(106, 34, 8, 40, 3), r(150, 34, 8, 40, 3), r(194, 34, 8, 40, 3), r(14, 44, 222, 6, 3)],
};

const PROP_SHEET: PlaceholderImage = {
  viewBox: '0 0 250 100',
  width: 150,
  height: 60,
  shapes: [r(14, 26, 46, 48, 5), r(72, 26, 14, 48, 4), r(98, 26, 46, 48, 5), r(164, 14, 72, 72, 8)],
};

const CHARACTERS: SceneAssetData[] = [
  { id: 'ali', name: 'Ali', sub: 'Looks the scene uses', look: 'Jacket', image: CHARACTER_SHEET },
  { id: 'mara', name: 'Mara', sub: 'Looks the scene uses', look: 'Coat', image: CHARACTER_SHEET },
  { id: 'reyes', name: 'Captain Reyes', sub: 'Looks the scene uses', look: 'Uniform', image: CHARACTER_SHEET },
];

const LOCATION_AND_PROPS: SceneAssetData[] = [
  { id: 'open-water', name: 'Open water', sub: 'Location', look: 'Night', image: LOCATION_SHEET },
  { id: 'ferry-ticket', name: 'Ferry ticket', sub: 'Prop', look: 'Torn', image: PROP_SHEET },
];

const sceneText = (slugline: string): SceneTextRun[] => [
  { text: slugline, bold: true },
  { text: '\n\nThe engine coughs and dies. Ali lets the wheel go.\n\n' },
  { text: 'MARA', bold: true },
  { text: '\nYou heard that too.\n\n' },
  { text: 'ALI', bold: true },
  { text: '\nI heard nothing.' },
];

const BASE = {
  facts: ['1:05 estimated', '3 characters', 'Open water'],
  summary: 'Ali and Mara cross open water in the dark. The engine fails. Neither says what they know, and the radio stays off.',
  characters: CHARACTERS,
  locationAndProps: LOCATION_AND_PROPS,
  filmLook: 'Project default',
} as const;

/** scene-review.html and scene-approve-confirm.html: S05, not approved, one Edit with Claude exchange. */
export const SCENE_REVIEW: SceneData = {
  ...BASE,
  heading: 'S05 · Night crossing',
  slugline: 'EXT. OPEN WATER - NIGHT',
  sceneText: sceneText('EXT. OPEN WATER - NIGHT'),
  exchanges: [
    {
      id: 'x1',
      request: 'Move the engine failure to the start and make it rain.',
      reply: 'Updated the scene. The engine fails in the first line and the weather is rain.',
      changed: ['Scene text', 'Weather: rain'],
    },
  ],
  draft: 'Give Mara a line about the radio.',
};

/** scene-approved.html: S04, approved. */
export const SCENE_APPROVED: SceneData = {
  ...BASE,
  heading: 'S04 · The last ferry',
  slugline: 'INT. FERRY CABIN - NIGHT',
  sceneText: sceneText('INT. FERRY CABIN - NIGHT'),
  exchanges: [],
  draft: '',
};

/** The three scene screens show one generation running. */
export const SCENE_STATUS: StatusBarProps = { items: REF_STATUS.items, right: ['412 GB free', '1 generation running'] };
