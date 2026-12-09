// Reconciler (E2-T01, DL-134 (4), A-E2-2…A-E2-5): bring a stored editor project up to date with the film's
// assembly plan. Pure; never moves, replaces or deletes an `origin:'user'` clip (it returns an offer instead).
import type { EditorElement, EditorProject, EditorSyncChange, EditorSyncOffer } from '@kine/schema';
import { ticksPerFrame } from '@kine/schema';
import type { AssemblyEntry } from './assemble';
import { buildAssembledProject, clipName, entryDuration, makeClip, sceneMarkerLabel, type EditorVideoClip } from './build';

type Fps = 24 | 25 | 30;
const keyOf = (s: { shotId: string; cardId: string }) => `${s.shotId}\u0000${s.cardId}`;
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const KIND_ORDER = { swap: 0, move: 1, remove: 2 } as const;

interface Item {
  el: EditorElement;
  idx: number | null; // plan index when linked to an entry
  auto: boolean; // laid out by the cursor walk
}

function withMedia(el: EditorVideoClip, e: AssemblyEntry, fps: Fps, keepTrims: boolean): EditorVideoClip {
  const full = entryDuration(e, fps);
  const fits = keepTrims && el.trimStart + el.trimEnd + ticksPerFrame(fps) <= full;
  const trimStart = fits ? el.trimStart : 0;
  const trimEnd = fits ? el.trimEnd : 0;
  return {
    ...el, assetId: e.assetId, name: clipName(e), trimStart, trimEnd, duration: full - trimStart - trimEnd,
    source: { shotId: e.shotId, cardId: e.cardId, takeId: e.takeId, assetId: e.assetId },
  };
}

export function reconcile(args: { project: EditorProject; plan: { entries: AssemblyEntry[] }; fps: Fps; accept?: readonly string[] }): {
  project: EditorProject;
  changes: EditorSyncChange[];
  offers: EditorSyncOffer[];
} {
  const { project, plan, fps } = args;
  const acc = new Set(args.accept ?? []);
  const entries = plan.entries;
  const changes: EditorSyncChange[] = [];
  const offers: EditorSyncOffer[] = [];
  const change = (kind: EditorSyncChange['kind'], el: EditorElement) => changes.push({ kind, elementId: el.id, name: el.name });

  const entryIdx = new Map<string, number>();
  entries.forEach((e, i) => entryIdx.set(keyOf(e), i));

  // 1. classify the stored main elements
  const items: Item[] = [];
  const claimed = new Set<number>();
  const replaced = new Set<string>();
  for (const el of project.tracks.main.elements) {
    const src = el.type === 'video' ? el.source : null;
    if (el.type !== 'video' || !src) {
      items.push({ el, idx: null, auto: false });
      continue;
    }
    const idx = entryIdx.get(keyOf(src));
    if (idx === undefined) {
      // linked, but its entry is gone
      if (el.origin === 'auto' || acc.has(`remove:${el.id}`)) change('remove', el);
      else {
        offers.push({ id: `remove:${el.id}`, kind: 'remove', elementId: el.id, name: el.name, newName: null });
        items.push({ el, idx: null, auto: false });
      }
      continue;
    }
    if (claimed.has(idx)) {
      items.push({ el, idx: null, auto: false }); // duplicate link: fixed like an unlinked element
      continue;
    }
    claimed.add(idx);
    const e = entries[idx]!;
    if (el.origin === 'auto') {
      if (src.takeId === e.takeId && src.assetId === e.assetId) items.push({ el, idx, auto: true });
      else {
        const next = withMedia(el, e, fps, false);
        replaced.add(el.id);
        change('replace', next);
        items.push({ el: next, idx, auto: true });
      }
    } else if (src.takeId === e.takeId) {
      items.push({ el, idx, auto: false });
    } else {
      const id = `swap:${el.id}:${e.takeId}`;
      if (acc.has(id)) {
        const next = withMedia(el, e, fps, true);
        replaced.add(el.id);
        change('replace', next);
        items.push({ el: next, idx, auto: false });
      } else {
        offers.push({ id, kind: 'swap', elementId: el.id, name: el.name, newName: clipName(e) });
        items.push({ el, idx, auto: false });
      }
    }
  }
  const used = new Set<string>();
  const collect = (els: readonly EditorElement[]) => els.forEach((x) => used.add(x.id));
  collect(project.tracks.main.elements);
  project.tracks.overlay.forEach((t) => collect(t.elements));
  project.tracks.audio.forEach((t) => collect(t.elements));
  const inserted = new Set<string>();
  entries.forEach((e, idx) => {
    if (claimed.has(idx)) return;
    let id = `clip-${e.shotId}`;
    if (used.has(id)) id = `clip-${e.shotId}-${e.cardId}`;
    let n = 2;
    while (used.has(id)) id = `clip-${e.shotId}-${e.cardId}-${n++}`;
    used.add(id);
    const el = makeClip(e, fps, id, 0);
    inserted.add(id);
    change('insert', el);
    items.push({ el, idx, auto: true });
  });

  // 2. layout (A-E2-3)
  const layout = (movable: ReadonlySet<string>): Map<Item, number> => {
    const pos = new Map<Item, number>();
    const isAuto = (it: Item) => it.auto || movable.has(it.el.id);
    const fixed = items.filter((it) => !isAuto(it));
    const byIdx = new Map<number, Item>();
    for (const it of items) if (it.idx !== null) byIdx.set(it.idx, it);
    for (const it of fixed) pos.set(it, it.el.startTime);
    let cursor = 0;
    for (let i = 0; i < entries.length; i++) {
      const it = byIdx.get(i);
      if (!it) continue;
      if (!isAuto(it)) {
        cursor = Math.max(cursor, it.el.startTime + it.el.duration);
        continue;
      }
      let start = cursor;
      for (let moved = true; moved; ) {
        moved = false;
        for (const f of fixed) {
          if (start < f.el.startTime + f.el.duration && f.el.startTime < start + it.el.duration) {
            start = f.el.startTime + f.el.duration;
            moved = true;
          }
        }
      }
      pos.set(it, start);
      cursor = start + it.el.duration;
    }
    return pos;
  };
  const moveOffers = (pos: Map<Item, number>, movable: ReadonlySet<string>): EditorSyncOffer[] => {
    const linked = items.filter((it) => it.idx !== null);
    const out: EditorSyncOffer[] = [];
    for (const it of linked) {
      if (it.auto || movable.has(it.el.id)) continue;
      const s = pos.get(it)!;
      const bad = linked.some((o) => o !== it && ((o.idx! < it.idx! && pos.get(o)! > s) || (o.idx! > it.idx! && pos.get(o)! < s)));
      if (bad) out.push({ id: `move:${it.el.id}`, kind: 'move', elementId: it.el.id, name: it.el.name, newName: null });
    }
    return out;
  };
  let movable: ReadonlySet<string> = new Set();
  let pos = layout(movable);
  let mv = moveOffers(pos, movable);
  const accepted = new Set(mv.filter((o) => acc.has(o.id)).map((o) => o.elementId));
  if (accepted.size > 0) {
    movable = accepted;
    pos = layout(movable);
    mv = moveOffers(pos, movable);
  }
  offers.push(...mv);

  // 3. apply positions
  const result: EditorElement[] = [];
  for (const it of items) {
    const start = pos.get(it)!;
    if (start !== it.el.startTime && !inserted.has(it.el.id) && !replaced.has(it.el.id) && (it.auto || movable.has(it.el.id))) change('move', it.el);
    result.push({ ...it.el, startTime: start });
  }
  const sorted = result.map((el, i) => ({ el, i })).sort((a, b) => a.el.startTime - b.el.startTime || a.i - b.i).map((x) => x.el);

  // 4. scene markers (A-E2-4)
  const firstOfScene = new Map<string, { time: number; entry: AssemblyEntry }>();
  for (const el of sorted) {
    if (el.type !== 'video' || !el.source) continue;
    const idx = entryIdx.get(keyOf(el.source));
    if (idx === undefined) continue;
    const e = entries[idx]!;
    if (!firstOfScene.has(e.sceneId)) firstOfScene.set(e.sceneId, { time: el.startTime, entry: e });
  }
  const placed = new Set<string>();
  const markers: EditorProject['markers'] = [];
  for (const m of project.markers) {
    if (m.sceneId === null) {
      markers.push(m);
      continue;
    }
    const f = firstOfScene.get(m.sceneId);
    if (!f || placed.has(m.sceneId)) continue;
    placed.add(m.sceneId);
    markers.push({ ...m, time: f.time, label: sceneMarkerLabel(f.entry) });
  }
  for (const [sceneId, f] of firstOfScene) {
    if (!placed.has(sceneId)) markers.push({ id: `scene-${sceneId}`, time: f.time, label: sceneMarkerLabel(f.entry), sceneId });
  }

  offers.sort((a, b) => cmp(a.elementId, b.elementId) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  return {
    project: { ...project, tracks: { ...project.tracks, main: { ...project.tracks.main, elements: sorted } }, markers },
    changes,
    offers,
  };
}

// "Rebuild from canvas": the freshly built assembled project, plus the change list against the stored one.
export function rebuildDiff(project: EditorProject, plan: { entries: AssemblyEntry[] }, fps: Fps): { project: EditorProject; changes: EditorSyncChange[] } {
  const built = buildAssembledProject(plan, fps);
  const next: EditorProject = { ...built, tracks: { ...built.tracks, overlay: project.tracks.overlay, audio: project.tracks.audio } };
  const oldById = new Map(project.tracks.main.elements.map((e) => [e.id, e]));
  const newById = new Map(next.tracks.main.elements.map((e) => [e.id, e]));
  const changes: EditorSyncChange[] = [];
  for (const o of project.tracks.main.elements) if (!newById.has(o.id)) changes.push({ kind: 'remove', elementId: o.id, name: o.name });
  for (const n of next.tracks.main.elements) {
    const o = oldById.get(n.id);
    if (!o) changes.push({ kind: 'insert', elementId: n.id, name: n.name });
    else if ('assetId' in o && 'assetId' in n && o.assetId !== n.assetId) changes.push({ kind: 'replace', elementId: n.id, name: n.name });
    else if (o.startTime !== n.startTime || o.duration !== n.duration) changes.push({ kind: 'move', elementId: n.id, name: n.name });
  }
  return { project: next, changes };
}
