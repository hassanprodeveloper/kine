// Reconciler (E2-T01, DL-134 (4), A-E2-2…A-E2-5): bring a stored editor project up to date with the film's
// assembly plan. Pure; never moves, replaces or deletes an `origin:'user'` clip (it returns an offer instead).
import type { EditorElement, EditorProject, EditorSyncChange, EditorSyncOffer } from '@kine/schema';
import { ticksPerFrame } from '@kine/schema';
import type { AssemblyEntry, AssemblySkip } from './assemble';
import { buildAssembledProject, clipName, entryDuration, filmOrder, makeClip, makePlaceholder, sceneMarkerLabel, type AssemblyPlan, type EditorVideoClip } from './build';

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

export function reconcile(args: { project: EditorProject; plan: AssemblyPlan; fps: Fps; accept?: readonly string[] }): {
  project: EditorProject;
  changes: EditorSyncChange[];
  offers: EditorSyncOffer[];
} {
  const { project, plan, fps } = args;
  const acc = new Set(args.accept ?? []);
  const film = filmOrder(plan);
  const entries = film.map((s) => s.entry);
  const skipAt = new Map<string, number>(); // shotId -> film index of its skip
  const changes: EditorSyncChange[] = [];
  const offers: EditorSyncOffer[] = [];
  const change = (kind: EditorSyncChange['kind'], el: EditorElement) => changes.push({ kind, elementId: el.id, name: el.name });

  const entryIdx = new Map<string, number>();
  film.forEach((s, i) => (s.entry ? entryIdx.set(keyOf(s.entry), i) : skipAt.set(s.skip.shotId, i)));
  const skipOf = (i: number): AssemblySkip => film[i]!.skip!;
  // a shot with any stored linked element (clip or slot, any origin, any track) gets no new slot
  const linkedShots = new Set<string>();
  for (const t of [project.tracks.main, ...project.tracks.overlay, ...project.tracks.audio])
    for (const el of t.elements) {
      if (el.type === 'video' && el.source) linkedShots.add(el.source.shotId);
      if (el.type === 'placeholder') linkedShots.add(el.shotId);
    }
  const skipClaimed = new Set<number>();
  // E3-T01a (A-E3-5): a linked video on an overlay track claims its entry; an excluded pair gets no clip, its shot no slot
  const overlayClaimed = new Set<number>();
  for (const t of project.tracks.overlay)
    for (const el of t.elements) {
      const i = el.type === 'video' && el.source ? entryIdx.get(keyOf(el.source)) : undefined;
      if (i !== undefined) overlayClaimed.add(i);
    }
  const excludedKeys = new Set(project.excluded.map(keyOf));
  const excludedShots = new Set(project.excluded.map((x) => x.shotId));

  // 1. classify the stored main elements
  const items: Item[] = [];
  const claimed = new Set<number>();
  const replaced = new Set<string>();
  const slots: EditorElement[] = [];
  for (const el of project.tracks.main.elements) {
    const src = el.type === 'video' ? el.source : null;
    if (el.type === 'placeholder') {
      slots.push(el);
      continue;
    }
    if (el.type !== 'video' || !src) {
      items.push({ el, idx: null, auto: false });
      continue;
    }
    const idx = entryIdx.get(keyOf(src));
    if (idx === undefined) {
      // linked, but its entry is gone
      const si = skipAt.get(src.shotId);
      if (el.origin === 'auto' && si !== undefined && !skipClaimed.has(si)) {
        skipClaimed.add(si);
        const ph = makePlaceholder(skipOf(si), fps, el.id, el.startTime);
        replaced.add(el.id);
        change('replace', ph);
        items.push({ el: ph, idx: si, auto: true });
      } else if (el.origin === 'auto' || acc.has(`remove:${el.id}`)) change('remove', el);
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
  // stored slots: kept (refreshed), replaced by a clip when the shot got an entry, or removed
  for (const el of slots as Extract<EditorElement, { type: 'placeholder' }>[]) {
    const ei = film.findIndex((s, i) => s.entry !== undefined && s.entry.shotId === el.shotId && !claimed.has(i) && !overlayClaimed.has(i));
    if (ei >= 0) {
      claimed.add(ei);
      const clip = makeClip(film[ei]!.entry!, fps, el.id, el.startTime);
      replaced.add(el.id);
      change('replace', clip);
      items.push({ el: clip, idx: ei, auto: true });
      continue;
    }
    const si = skipAt.get(el.shotId);
    if (si !== undefined && !skipClaimed.has(si)) {
      skipClaimed.add(si);
      const fresh = makePlaceholder(skipOf(si), fps, el.id, el.startTime);
      items.push({ el: fresh, idx: si, auto: true });
    } else change('remove', el);
  }
  const used = new Set<string>();
  const collect = (els: readonly EditorElement[]) => els.forEach((x) => used.add(x.id));
  collect(project.tracks.main.elements);
  project.tracks.overlay.forEach((t) => collect(t.elements));
  project.tracks.audio.forEach((t) => collect(t.elements));
  const inserted = new Set<string>();
  film.forEach((slot, idx) => {
    if (slot.skip) {
      if (skipClaimed.has(idx) || linkedShots.has(slot.skip.shotId) || excludedShots.has(slot.skip.shotId)) return;
      const id = ['', `-${idx}`].map((x) => `clip-${slot.skip!.shotId}${x}`).find((c) => !used.has(c)) ?? `clip-${slot.skip.shotId}-slot-${idx}`;
      used.add(id);
      const ph = makePlaceholder(slot.skip, fps, id, 0);
      inserted.add(id);
      change('insert', ph);
      items.push({ el: ph, idx, auto: true });
      return;
    }
    const e = slot.entry;
    if (claimed.has(idx) || overlayClaimed.has(idx) || excludedKeys.has(keyOf(e))) return;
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
    for (let i = 0; i < film.length; i++) {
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
  const firstOfScene = new Map<string, { time: number; entry: { sceneNo: number; sceneTitle: string } }>();
  for (const el of sorted) {
    let e: { sceneId: string; sceneNo: number; sceneTitle: string } | undefined;
    if (el.type === 'video' && el.source) {
      const idx = entryIdx.get(keyOf(el.source));
      e = idx === undefined ? undefined : entries[idx];
    } else if (el.type === 'placeholder') {
      const si = skipAt.get(el.shotId);
      e = si === undefined ? undefined : skipOf(si);
    }
    if (!e) continue;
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
export function rebuildDiff(project: EditorProject, plan: AssemblyPlan, fps: Fps): { project: EditorProject; changes: EditorSyncChange[] } {
  const built = buildAssembledProject(plan, fps);
  const next: EditorProject = { ...built, tracks: { ...built.tracks, overlay: project.tracks.overlay, audio: project.tracks.audio }, excluded: [] };
  const oldById = new Map(project.tracks.main.elements.map((e) => [e.id, e]));
  const newById = new Map(next.tracks.main.elements.map((e) => [e.id, e]));
  const changes: EditorSyncChange[] = [];
  for (const o of project.tracks.main.elements) if (!newById.has(o.id)) changes.push({ kind: 'remove', elementId: o.id, name: o.name });
  for (const n of next.tracks.main.elements) {
    const o = oldById.get(n.id);
    if (!o) changes.push({ kind: 'insert', elementId: n.id, name: n.name });
    else if (o.type !== n.type || ('assetId' in o && 'assetId' in n && o.assetId !== n.assetId)) changes.push({ kind: 'replace', elementId: n.id, name: n.name });
    else if (o.startTime !== n.startTime || o.duration !== n.duration) changes.push({ kind: 'move', elementId: n.id, name: n.name });
  }
  return { project: next, changes };
}
