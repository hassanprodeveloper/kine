// Contract: the source times the decoder requests across a clip boundary, with a fake sink (node: no WebCodecs).
import { emptyEditorProject, type EditorElement } from '@kine/schema';
import { expect, it } from 'vitest';
import { PlaybackDecoder, type ClipSource } from './decoder';

const F = 5000;
const clip = (id: string, assetId: string, startTime: number, duration: number, trimStart: number): EditorElement => ({
  id, name: id, type: 'video', assetId, startTime, duration, trimStart, trimEnd: 0, hidden: false, origin: 'auto', muted: false, source: null,
});

it('requests source seconds across the boundary and opens the next clip ahead of it', async () => {
  const opened: string[] = [];
  const requests: Array<[string, number]> = [];
  const open = async (url: string): Promise<ClipSource> => {
    opened.push(url);
    return {
      frame: async (s) => {
        requests.push([url, s]);
        return null;
      },
      audio: () => null,
      dispose: () => undefined,
    };
  };
  const p = emptyEditorProject();
  p.tracks.main.elements = [clip('c1', 'A', 0, 48 * F, 0), clip('c2', 'B', 48 * F, 24 * F, 24 * F)];
  const d = new PlaybackDecoder('proj', open);
  for (const frame of [46, 47, 48, 49]) await d.frameAt(p, frame * F);
  expect(opened).toHaveLength(2);
  expect(opened[0]).toContain('/A');
  expect(opened[1]).toContain('/B');
  expect(requests.map(([u, s]) => [u.slice(u.indexOf('/p/')).split('?')[0]!.split('/').pop(), s])).toEqual([
    ['A', 46 / 24],
    ['A', 47 / 24],
    ['B', 24 / 24],
    ['B', 25 / 24],
  ]);
});
