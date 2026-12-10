// Seeded generators for the command tests (A-E3-1): a small PRNG, random valid projects and random edits of them.
import { EditorProjectSchema, emptyEditorProject, type EditorElement, type EditorProject, type EditorTrack } from '@kine/schema';

export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export type Rng = () => number;
export const int = (r: Rng, n: number): number => Math.floor(r() * n);
export const pickOf = <T>(r: Rng, xs: readonly T[]): T => xs[int(r, xs.length)]!;

let counter = 0;
export function element(r: Rng, kind: 'main' | 'overlay' | 'audio'): EditorElement {
  const id = `e${++counter}`;
  const base = { id, name: id, startTime: int(r, 100) * 1000, duration: (1 + int(r, 50)) * 1000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const };
  if (kind === 'audio') return { ...base, type: 'audio', assetId: `a${id}`, muted: false };
  if (kind === 'main' && r() < 0.2) return { ...base, type: 'placeholder', shotId: 's', sceneId: 'sc' };
  if (r() < 0.3) return { ...base, type: 'image', assetId: `a${id}` };
  return { ...base, type: 'video', assetId: `a${id}`, muted: false, source: null };
}
const track = (r: Rng, id: string, kind: 'main' | 'overlay' | 'audio', n: number): EditorTrack => ({ id, name: id, muted: false, hidden: false, elements: Array.from({ length: n }, () => element(r, kind)) });

export function randomProject(r: Rng): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main = track(r, 'main', 'main', int(r, 5));
  p.tracks.overlay = Array.from({ length: int(r, 3) }, () => track(r, `o${++counter}`, 'overlay', int(r, 3)));
  p.tracks.audio = Array.from({ length: int(r, 3) }, () => track(r, `u${++counter}`, 'audio', int(r, 3)));
  p.markers = Array.from({ length: int(r, 3) }, () => ({ id: `m${++counter}`, time: int(r, 100) * 1000, label: 'L', sceneId: null }));
  p.excluded = r() < 0.3 ? [{ shotId: 'x', cardId: `c${++counter}` }] : [];
  return p;
}

const lists = (p: EditorProject): { t: EditorTrack; kind: 'main' | 'overlay' | 'audio' }[] => [
  { t: p.tracks.main, kind: 'main' },
  ...p.tracks.overlay.map((t) => ({ t, kind: 'overlay' as const })),
  ...p.tracks.audio.map((t) => ({ t, kind: 'audio' as const })),
];
const okOn = (kind: string, type: string) => (kind === 'main' ? type !== 'text' && type !== 'audio' : kind === 'overlay' ? type !== 'placeholder' && type !== 'audio' : type === 'audio');

/** A random valid edit of the project: field changes, moves between tracks, reorders, adds, removes, track and marker changes. */
export function mutate(r: Rng, src: EditorProject, ops = 1 + int(r, 4)): EditorProject {
  const p = structuredClone(src);
  for (let i = 0; i < ops; i++) {
    const all = lists(p);
    const els = all.flatMap(({ t }) => t.elements.map((e) => ({ e, t })));
    switch (int(r, 9)) {
      case 0: {
        const x = els.filter((q) => q.e.type !== 'placeholder');
        if (x.length) {
          const q = pickOf(r, x);
          q.e.startTime = int(r, 100) * 1000;
          q.e.origin = 'user';
        }
        break;
      }
      case 1: {
        if (els.length) {
          const q = pickOf(r, els);
          q.t.elements.splice(q.t.elements.indexOf(q.e), 1);
        }
        break;
      }
      case 2: {
        const dst = pickOf(r, all);
        const e = element(r, dst.kind);
        dst.t.elements.splice(int(r, dst.t.elements.length + 1), 0, e);
        break;
      }
      case 3: {
        if (els.length) {
          const q = pickOf(r, els);
          const dst = pickOf(r, all.filter((d) => okOn(d.kind, q.e.type)));
          if (dst !== undefined) {
            q.t.elements.splice(q.t.elements.indexOf(q.e), 1);
            dst.t.elements.splice(int(r, dst.t.elements.length + 1), 0, q.e);
          }
        }
        break;
      }
      case 4: {
        const dst = pickOf(r, all);
        if (dst.t.elements.length > 1) {
          const a = int(r, dst.t.elements.length);
          const b = int(r, dst.t.elements.length);
          [dst.t.elements[a], dst.t.elements[b]] = [dst.t.elements[b]!, dst.t.elements[a]!];
        }
        break;
      }
      case 5: {
        const kind = r() < 0.5 ? 'overlay' : 'audio';
        p.tracks[kind].splice(int(r, p.tracks[kind].length + 1), 0, track(r, `n${++counter}`, kind, int(r, 2)));
        break;
      }
      case 6: {
        const kind = r() < 0.5 ? 'overlay' : 'audio';
        if (p.tracks[kind].length) p.tracks[kind].splice(int(r, p.tracks[kind].length), 1);
        break;
      }
      case 7: {
        const q = pickOf(r, all);
        q.t.name = `${q.t.name}x`;
        q.t.muted = !q.t.muted;
        if (r() < 0.3 && p.tracks.overlay.length > 1) p.tracks.overlay.reverse();
        break;
      }
      default: {
        if (p.markers.length && r() < 0.5) p.markers.splice(int(r, p.markers.length), 1);
        else p.markers.splice(int(r, p.markers.length + 1), 0, { id: `m${++counter}`, time: int(r, 100) * 1000, label: 'L', sceneId: null });
        p.excluded = r() < 0.5 ? [] : [{ shotId: 'x', cardId: `c${++counter}` }];
      }
    }
  }
  return EditorProjectSchema.parse(p);
}
