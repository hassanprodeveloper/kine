// Id-keyed project patches (E3-T01b, A-E3-2). A patch records what a command changed by id, so undo applies to the *current* project
// and keeps engine changes made to other ids in between. No upstream file: replaces the upstream snapshot commands
// (`commands/timeline/tracks-snapshot.ts`), which restore whole track lists.
import type { EditorElement, EditorProject, EditorTrack } from '@kine/schema';

export type TrackKind = 'main' | 'overlay' | 'audio';
type Marker = EditorProject['markers'][number];
interface ElementLoc {
  el: EditorElement;
  trackId: string;
  index: number;
}
interface TrackMeta {
  kind: TrackKind;
  index: number;
  name: string;
  muted: boolean;
  hidden: boolean;
}
interface Change<T> {
  id: string;
  before: T | null;
  after: T | null;
}
export interface ProjectPatch {
  elements: Change<ElementLoc>[];
  tracks: Change<TrackMeta>[];
  /** Overlay or audio ids in order, per side, when the order of tracks present on both sides changed. */
  order: { kind: TrackKind; before: string[]; after: string[] }[];
  markers: Change<{ m: Marker; index: number }>[];
  /** Every other top-level field, whole (`excluded`, and the project `background`: before/after value, absent when unset; E7-T02c). */
  other: { key: string; before: unknown; after: unknown }[];
}
export type PatchDirection = 'forward' | 'inverse';

export const isEmpty = (p: ProjectPatch): boolean => p.elements.length + p.tracks.length + p.order.length + p.markers.length + p.other.length === 0;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const clone = <T>(v: T): T => structuredClone(v);

function allTracks(p: EditorProject): { track: EditorTrack; kind: TrackKind; index: number }[] {
  return [
    { track: p.tracks.main, kind: 'main', index: 0 },
    ...p.tracks.overlay.map((track, index) => ({ track, kind: 'overlay' as const, index })),
    ...p.tracks.audio.map((track, index) => ({ track, kind: 'audio' as const, index })),
  ];
}
function locate(p: EditorProject): Map<string, ElementLoc> {
  const m = new Map<string, ElementLoc>();
  for (const { track } of allTracks(p)) track.elements.forEach((el, index) => m.set(el.id, { el, trackId: track.id, index }));
  return m;
}
function metas(p: EditorProject): Map<string, TrackMeta> {
  return new Map(allTracks(p).map(({ track, kind, index }) => [track.id, { kind, index, name: track.name, muted: track.muted, hidden: track.hidden }]));
}

export function diffProject(before: EditorProject, after: EditorProject): ProjectPatch {
  const patch: ProjectPatch = { elements: [], tracks: [], order: [], markers: [], other: [] };
  // Tracks.
  const mb = metas(before);
  const ma = metas(after);
  for (const id of new Set([...mb.keys(), ...ma.keys()])) {
    const b = mb.get(id) ?? null;
    const a = ma.get(id) ?? null;
    if (b === null || a === null || b.name !== a.name || b.muted !== a.muted || b.hidden !== a.hidden) patch.tracks.push({ id, before: b && clone(b), after: a && clone(a) });
  }
  for (const kind of ['overlay', 'audio'] as const) {
    const ib = before.tracks[kind].map((t) => t.id);
    const ia = after.tracks[kind].map((t) => t.id);
    const common = (xs: string[], ys: string[]) => xs.filter((x) => ys.includes(x));
    if (!same(common(ib, ia), common(ia, ib))) patch.order.push({ kind, before: ib, after: ia });
  }
  // Elements: changed value or track, added, removed; and every survivor of a track whose relative order changed.
  const lb = locate(before);
  const la = locate(after);
  const touched = new Set<string>();
  for (const id of new Set([...lb.keys(), ...la.keys()])) {
    const b = lb.get(id);
    const a = la.get(id);
    if (b === undefined || a === undefined || b.trackId !== a.trackId || !same(b.el, a.el)) touched.add(id);
  }
  for (const { track } of allTracks(after)) {
    const seqA = track.elements.map((e) => e.id).filter((id) => lb.get(id)?.trackId === track.id && !touched.has(id));
    const seqB = (allTracks(before).find((t) => t.track.id === track.id)?.track.elements ?? []).map((e) => e.id).filter((id) => seqA.includes(id));
    if (!same(seqA, seqB)) seqA.forEach((id) => touched.add(id));
  }
  for (const id of touched) {
    const b = lb.get(id);
    const a = la.get(id);
    patch.elements.push({ id, before: b ? clone(b) : null, after: a ? clone(a) : null });
  }
  // Markers by id, with their index.
  const mkb = new Map(before.markers.map((m, index) => [m.id, { m, index }]));
  const mka = new Map(after.markers.map((m, index) => [m.id, { m, index }]));
  for (const id of new Set([...mkb.keys(), ...mka.keys()])) {
    const b = mkb.get(id);
    const a = mka.get(id);
    if (b === undefined || a === undefined || !same(b.m, a.m)) patch.markers.push({ id, before: b ? clone(b) : null, after: a ? clone(a) : null });
  }
  // Other top-level fields.
  const bo = before as unknown as Record<string, unknown>;
  const ao = after as unknown as Record<string, unknown>;
  for (const key of new Set([...Object.keys(bo), ...Object.keys(ao)])) {
    if (key === 'tracks' || key === 'markers' || key === 'version') continue;
    if (!same(bo[key], ao[key])) patch.other.push({ key, before: clone(bo[key]), after: clone(ao[key]) });
  }
  return patch;
}

/** The element types a track kind allows (schema `editor.ts` superRefine). */
const allowed = (kind: TrackKind, type: string): boolean => (kind === 'main' ? type === 'video' || type === 'image' || type === 'placeholder' : kind === 'overlay' ? type !== 'placeholder' && type !== 'audio' : type === 'audio');

export function applyPatch(project: EditorProject, patch: ProjectPatch, dir: PatchDirection): EditorProject {
  const pick = <T>(c: Change<T>): T | null => (dir === 'forward' ? c.after : c.before);
  const p = clone(project);
  // Tracks: remove, then add by target index, then fields.
  const removeIds = new Set(patch.tracks.filter((c) => pick(c) === null).map((c) => c.id));
  const displaced: EditorElement[] = [];
  for (const kind of ['overlay', 'audio'] as const) p.tracks[kind] = p.tracks[kind].filter((t) => !removeIds.has(t.id));
  const adds = patch.tracks.filter((c) => pick(c) !== null && !allTracks(p).some((t) => t.track.id === c.id) && pick(c)!.kind !== 'main');
  adds.sort((a, b) => pick(a)!.index - pick(b)!.index);
  for (const c of adds) {
    const m = pick(c)!;
    const list = p.tracks[m.kind as 'overlay' | 'audio'];
    list.splice(Math.min(m.index, list.length), 0, { id: c.id, name: m.name, muted: m.muted, hidden: m.hidden, elements: [] });
  }
  for (const c of patch.tracks) {
    const m = pick(c);
    const t = m === null ? undefined : allTracks(p).find((x) => x.track.id === c.id)?.track;
    if (m !== null && t !== undefined) Object.assign(t, { name: m.name, muted: m.muted, hidden: m.hidden });
  }
  for (const o of patch.order) {
    const target = dir === 'forward' ? o.after : o.before;
    const list = p.tracks[o.kind as 'overlay' | 'audio'];
    const slots = list.map((t, i) => (target.includes(t.id) ? i : -1)).filter((i) => i >= 0);
    const ordered = target.map((id) => list.find((t) => t.id === id)).filter((t): t is EditorTrack => t !== undefined);
    slots.forEach((slot, i) => {
      if (ordered[i] !== undefined) list[slot] = ordered[i]!;
    });
  }
  // Elements: take every patched id out (leave alone one already in its target state), then insert by ascending index.
  const cur = locate(p);
  const inserts: { c: Change<ElementLoc>; loc: ElementLoc }[] = [];
  const out = new Set<string>();
  for (const c of patch.elements) {
    const t = pick(c);
    const e = cur.get(c.id);
    if (t !== null && e !== undefined && e.trackId === t.trackId && e.index === t.index && same(e.el, t.el)) continue;
    if (e !== undefined) out.add(c.id);
    if (t !== null) inserts.push({ c, loc: t });
  }
  for (const { track } of allTracks(p)) track.elements = track.elements.filter((el) => (out.has(el.id) ? (displaced.push(el), false) : true));
  inserts.sort((a, b) => a.loc.index - b.loc.index);
  for (const { loc } of inserts) {
    let target = allTracks(p).find((t) => t.track.id === loc.trackId);
    if (target === undefined) {
      if (!allowed('main', loc.el.type)) continue;
      target = allTracks(p)[0]!;
    }
    target.track.elements.splice(Math.min(loc.index, target.track.elements.length), 0, clone(loc.el));
  }
  // Markers: take patched ids out, insert by ascending index.
  const mOut = new Set(patch.markers.map((c) => c.id));
  p.markers = p.markers.filter((m) => !mOut.has(m.id));
  const mIns = patch.markers.map((c) => pick(c)).filter((t): t is { m: Marker; index: number } => t !== null).sort((a, b) => a.index - b.index);
  for (const t of mIns) p.markers.splice(Math.min(t.index, p.markers.length), 0, clone(t.m));
  const po = p as unknown as Record<string, unknown>;
  for (const o of patch.other) {
    const v = dir === 'forward' ? o.after : o.before;
    if (v === undefined) delete po[o.key];
    else po[o.key] = clone(v);
  }
  return p;
}

/** Applying a patch in the opposite direction is the same patch with the sides swapped; used by the store to queue undo as a forward patch. */
export function invertPatch(p: ProjectPatch): ProjectPatch {
  const sw = <T extends { before: unknown; after: unknown }>(c: T): T => ({ ...c, before: c.after, after: c.before });
  return { elements: p.elements.map(sw), tracks: p.tracks.map(sw), order: p.order.map((o) => ({ ...o, before: o.after, after: o.before })), markers: p.markers.map(sw), other: p.other.map(sw) };
}
