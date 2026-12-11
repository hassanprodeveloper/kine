// E5-T05b (A-E5-10): the stub engine's Freesound answers. Two pages: 3 rows, then 1 (CC0 and CC BY).
import type { FreesoundResult } from '@kine/schema';

const row = (soundId: number, name: string, author: string, license: FreesoundResult['license'], durationMs: number): FreesoundResult => ({
  soundId,
  name,
  author,
  license,
  licenseName: license === 'cc0' ? 'Creative Commons 0' : 'Attribution 4.0',
  durationMs,
  url: `https://freesound.org/people/${author}/sounds/${soundId}/`,
});

export const FREESOUND_PAGES: FreesoundResult[][] = [
  [row(101, 'Rain on roof', 'soundsmith', 'cc-by', 2000), row(102, 'Door knock', 'knocker', 'cc0', 1500), row(103, 'Footsteps', 'walker', 'cc-by', 65_000)],
  [row(104, 'Wind', 'breeze', 'cc0', 3000)],
];

export const FREESOUND_ROWS = FREESOUND_PAGES.flat();
