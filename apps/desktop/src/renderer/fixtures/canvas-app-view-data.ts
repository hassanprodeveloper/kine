// Static content of reference/canvas-app-view.html beyond the shared pipeline nodes (canvas-data.ts).
// Placeholder take colours are fixture data: each line carries its kine-allow.
import type { CanvasToolbarItem } from '../canvas/design/CanvasToolbar';
import type { MinimapNode, MinimapRect } from '../canvas/design/Minimap';
import type { OutlineRow } from '../canvas/design/OutlineTree';
import type { TakeThumb } from '../canvas/design/Inspector';
import type { StatusBarProps } from '../shell/StatusBar';
import { REF_STATUS } from './shell-data';

/** The canvas viewport offset of the reference: `left:-1604px;top:-150px`. */
export const REF_OFFSET = { x: -1604, y: -150 };

/** Row ids are the canvas node ids where the node exists (canvas-data.ts POS). Glyphs without a SCREEN-MAP key are null. */
export const OUTLINE: readonly OutlineRow[] = [
  { id: 'idea', label: 'Idea', icon: 'sparkle', depth: 0, state: 'ok' },
  { id: 'script', label: 'Script', icon: 'script', depth: 0, state: 'ok' },
  { id: 'sheets-characters', label: 'Sheets · 6 characters', icon: 'chevr', depth: 0 },
  { id: 'sheets-props-locations', label: 'Sheets · 3 props, 9 locations', icon: 'chevr', depth: 0 },
  { id: 'scenes', label: 'Scenes', icon: 'film', depth: 0, state: 'ok' },
  { id: 's01', label: 'S01 Harbour at dawn', icon: 'chevd', depth: 1, state: 'ok' },
  { id: 's02', label: 'S02 Harbour crossing', icon: 'chevd', depth: 1, state: 'run' },
  { id: 's02-sh01', label: 'SH01', icon: 'play', depth: 2, state: 'ok' },
  { id: 's02-sh02', label: 'SH02', icon: 'play', depth: 2, state: 'ok' },
  { id: 's02-sh03', label: 'SH03', icon: 'play', depth: 2, state: 'run' },
  { id: 's02-sh04', label: 'SH04', icon: 'play', depth: 2 },
  { id: 's02-sh05', label: 'SH05', icon: 'play', depth: 2 },
  { id: 's03', label: 'S03 Customs hall', icon: 'chevr', depth: 1 },
  { id: 's04', label: 'S04 The last ferry', icon: 'chevr', depth: 1 },
  // Paperclip and scissors glyphs: no SCREEN-MAP key.
  { id: 'film', label: 'Film', icon: null, depth: 0 },
  { id: 'editor', label: 'Video editor', icon: null, depth: 0 },
];

/** The reference selects the S02 row. */
export const OUTLINE_SELECTED = 's02';

/** Select, Hand, Add node, Fit to screen: no SCREEN-MAP key for their glyphs. Redo draws the refresh glyph. */
export const TOOLS: readonly CanvasToolbarItem[] = [
  { id: 'select', label: 'Select', icon: null, mode: true },
  { id: 'hand', label: 'Hand', icon: null, mode: true },
  { id: 'add', label: 'Add node', icon: null },
  'sep',
  { id: 'fit', label: 'Fit to screen', icon: null },
  { id: 'redo', label: 'Redo', icon: 'refresh' },
];

export const MINIMAP_NODES: readonly MinimapNode[] = [
  { id: 'idea', x: 8, y: 8, width: 14, height: 12, state: 'ok' },
  { id: 'script', x: 25, y: 8, width: 15, height: 14, state: 'ok' },
  { id: 'scenes', x: 62, y: 8, width: 16, height: 20 },
  { id: 'film', x: 128, y: 8, width: 20, height: 15, state: 'run' },
  { id: 'editor', x: 154, y: 8, width: 14, height: 7 },
  { id: 'ali', x: 45, y: 15, width: 13, height: 14, state: 'ok' },
  { id: 'mara', x: 45, y: 30, width: 13, height: 11, state: 'run' },
  { id: 'ferryDeck', x: 45, y: 43, width: 13, height: 14, state: 'ok' },
  { id: 'ticket', x: 45, y: 58, width: 13, height: 12, state: 'ok' },
  { id: 's01', x: 85, y: 8, width: 38, height: 15, state: 'ok' },
  { id: 's02', x: 85, y: 25, width: 38, height: 15, state: 'run' },
  { id: 's03', x: 85, y: 43, width: 38, height: 15 },
];

export const MINIMAP_VIEW: MinimapRect = { x: 83, y: 15, width: 41, height: 38 };

/** Canvas pixels per minimap pixel: the 880px-wide canvas viewport is the 41px view rectangle. */
export const MINIMAP_SCALE = 880 / 41;

export const TAKES: readonly TakeThumb[] = [
  { id: 't1', label: 'T1', poster: '#3d3b30' }, // kine-allow: ref canvas-app-view.html placeholder
  { id: 't2', label: 'T2', poster: '#33404a', selected: true }, // kine-allow: ref canvas-app-view.html placeholder
];

export const INSPECTOR = {
  title: 'S02 · SH02',
  prompt: 'Close on Mara at the gangway, breath visible, she waits without speaking. 35mm, cold light.',
  references: [
    { label: 'Image1', value: 'Ali · Jacket' },
    { label: 'Image2', value: 'Mara · Coat' },
    { label: 'Image3', value: 'Ferry deck' },
  ],
  generation: [
    { label: 'Model', value: 'Seedance 2.5' },
    { label: 'Quality', value: 'Draft · 480p · 16:9' },
    { label: 'Duration', value: '10 s' },
  ],
  seed: '48213907',
} as const;

export const APP_VIEW_STATUS: StatusBarProps = { items: REF_STATUS.items, right: ['412 GB free', '1 generation running'] };
