// Static Home A content from reference/home-a-history.html, home-a-empty.html and home-spec.html.
// Models and their frame support / options are home-spec.html's "illustrative values" (not provider facts; D2).
import type { GenItem, StudioModel, StudioRef } from '../home/studio/types';

export const HOME_A_MODELS: StudioModel[] = [
  {
    id: 'seedance-2.5', name: 'Seedance 2.5', provider: 'BytePlus', type: 'video', sub: 'Video · 15 s · 1080p',
    frames: { first: true, last: true },
    // home-a-history.html counter: "4 of 9 images · 1 of 3 videos · 1 of 3 audio".
    limits: { image: 9, video: 3, audio: 3 },
    // home-a-history.html composer bar.
    options: [{ label: '16:9' }, { label: '10 s' }, { label: '720p' }, { label: 'Audio on', icon: 'mic' }],
  },
  // Other models: home-spec.html gives no default option values, so no option chips (H2 not built).
  { id: 'seedream-4.0', name: 'Seedream 4.0', provider: 'BytePlus', type: 'image', sub: 'Image · up to 4K', frames: { first: false, last: false }, limits: { image: 10 }, options: [] },
  { id: 'kling-3.0', name: 'Kling 3.0', provider: 'Kling', type: 'video', sub: 'Video · 10 s · 1080p', frames: { first: true, last: true }, limits: {}, options: [] },
  { id: 'hailuo-02', name: 'Hailuo 02', provider: 'MiniMax', type: 'video', sub: 'Video · 10 s · 1080p', frames: { first: true, last: false }, limits: { image: 1 }, options: [] },
  { id: 'nano-banana', name: 'Nano Banana', provider: 'Google', type: 'image', sub: 'Image · up to 2K', frames: { first: false, last: false }, limits: { image: 14 }, options: [] },
];

export const HOME_A_REFS: StudioRef[] = [
  { id: 'r1', kind: 'image', tag: 'first', poster: '#2f3b46' }, // kine-allow: ref home-a-history.html placeholder poster
  { id: 'r2', kind: 'image', tag: 'last', poster: '#3a3347' }, // kine-allow: ref home-a-history.html placeholder poster
  { id: 'r3', kind: 'image', tag: 'ref', poster: '#2b3440' }, // kine-allow: ref home-a-history.html placeholder poster
  { id: 'r4', kind: 'image', tag: 'ref', poster: '#463a31' }, // kine-allow: ref home-a-history.html placeholder poster
  { id: 'r5', kind: 'video', tag: 'ref', poster: '#3d3b30' }, // kine-allow: ref home-a-history.html placeholder poster
  { id: 'r6', kind: 'audio', tag: 'ref' },
];

/** Shade over the lower third of a ready poster (home-a-history.html); GenCard reads it as --poster-shade. */
export const POSTER_SHADE = 'rgba(0,0,0,.28)'; // kine-allow: ref home-a-history.html placeholder poster shade

export const HOME_A_PROMPT = 'A paper boat drifting down a rain-soaked street at night, slow tracking shot, neon reflections.';

/** home-a-history.html: "128 generations · saved on this computer"; only the 12 cards below are loaded. */
export const HOME_A_TOTAL = 128;

// Failed, paused and unknown cards show their reason or note instead of the prompt; the reference has no prompt for them.
export const HOME_A_HISTORY: GenItem[] = [
  { id: 'g1', state: 'refining', type: 'video', prompt: HOME_A_PROMPT, meta: 'Seedance 2.5 · 10 s', time: 'Just now' },
  { id: 'g2', state: 'generating', type: 'video', prompt: 'Ali crosses the ferry deck at dawn, handheld, cold light.', meta: 'Seedance 2.5 · 10 s', time: '1 min ago', elapsed: '0:42', progress: 40 },
  { id: 'g3', state: 'waiting', type: 'video', prompt: 'Slow push-in on a lighthouse in a storm, wide lens.', meta: 'Kling 3.0 · 5 s', time: '1 min ago' },
  { id: 'g4', state: 'submitting', type: 'image', prompt: 'Studio portrait of a ferry captain in a yellow raincoat, soft window light.', meta: 'Nano Banana · 1:1', time: '2 min ago', progress: 15 },
  {
    id: 'g5', state: 'ready', type: 'video', prompt: 'Close on hands lighting a lantern, shallow depth of field.', meta: 'Seedance 2.5 · 8 s', time: '12 min ago',
    poster: '#3a3347', // kine-allow: ref home-a-history.html placeholder poster
    duration: '10 s', favorite: true,
  },
  {
    id: 'g6', state: 'ready', type: 'image', prompt: 'Harbour at dawn, fog, a single ferry light, film grain.', meta: 'Nano Banana · 16:9', time: '25 min ago',
    poster: '#2b3440', // kine-allow: ref home-a-history.html placeholder poster
    favorite: true,
  },
  { id: 'g7', state: 'failed', type: 'video', prompt: '', meta: 'Kling 3.0 · 5 s', time: '31 min ago', reason: 'Content filter rejected the prompt.' },
  { id: 'g8', state: 'paused', type: 'video', prompt: '', meta: 'Hailuo 02 · 6 s', time: '40 min ago' },
  {
    id: 'g9', state: 'ready', type: 'image', prompt: 'Poster of a lone ferry on black water, text-free.', meta: 'Seedream 4.0 · 3:4', time: '1 h ago',
    poster: '#3d3b30', // kine-allow: ref home-a-history.html placeholder poster
    favorite: false,
  },
  {
    id: 'g10', state: 'ready', type: 'video', prompt: 'Mara waits at the gangway, breath visible, no dialogue.', meta: 'Seedance 2.5 · 12 s', time: '2 h ago',
    poster: '#4a4033', // kine-allow: ref home-a-history.html placeholder poster
    duration: '10 s', favorite: false,
  },
  { id: 'g11', state: 'unknown', type: 'video', prompt: '', meta: 'Kling 3.0 · 10 s', time: '3 h ago' },
  {
    id: 'g12', state: 'ready', type: 'image', prompt: 'Close portrait, tired eyes, torn jacket, cold light.', meta: 'Nano Banana · 4:5', time: 'Yesterday',
    poster: '#2d3f3a', // kine-allow: ref home-a-history.html placeholder poster
    favorite: true,
  },
];
