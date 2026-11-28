// Pure Home A rules (behavior-and-motion.md §2): H1, H3, H5, H12 and the references counter (H4).
import type { GenItem, HistoryFilter, MediaType, RefKind, RefTag, StudioModel, StudioRef } from './types';

/** H3: the selected type's models grouped by provider, in first-seen provider order. */
export function groupByProvider(models: readonly StudioModel[], type: MediaType): Array<{ provider: string; models: StudioModel[] }> {
  const groups: Array<{ provider: string; models: StudioModel[] }> = [];
  for (const m of models) {
    if (m.type !== type) continue;
    let g = groups.find((x) => x.provider === m.provider);
    if (g === undefined) {
      g = { provider: m.provider, models: [] };
      groups.push(g);
    }
    g.models.push(m);
  }
  return groups;
}

/** H1: keep the selection when it is of the new type, else the first configured model of that type, else none. */
export function modelForType(models: readonly StudioModel[], selectedId: string | null, type: MediaType): string | null {
  const current = models.find((m) => m.id === selectedId);
  if (current !== undefined && current.type === type) return current.id;
  return models.find((m) => m.type === type)?.id ?? null;
}

/** H5: the tags the tag menu offers for a model; First and Last only when the model supports them. */
export function tagChoices(model: StudioModel | undefined): RefTag[] {
  const out: RefTag[] = [];
  if (model?.frames.first === true) out.push('first');
  if (model?.frames.last === true) out.push('last');
  out.push('ref');
  return out;
}

/** H5: First and Last are used once; choosing one again moves it (the previous holder becomes a Reference). */
export function setTag(refs: readonly StudioRef[], id: string, tag: RefTag): StudioRef[] {
  return refs.map((r) => {
    if (r.id === id) return { ...r, tag };
    if (tag !== 'ref' && r.tag === tag) return { ...r, tag: 'ref' };
    return r;
  });
}

const KIND_LABEL: Record<RefKind, string> = { image: 'images', video: 'videos', audio: 'audio' };

/** Counter text from home-a-history.html: "4 of 9 images · 1 of 3 videos · 1 of 3 audio". */
export function refsCounter(refs: readonly StudioRef[], model: StudioModel | undefined): string {
  if (model === undefined) return '';
  return (['image', 'video', 'audio'] as const)
    .filter((k) => model.limits[k] !== undefined)
    .map((k) => `${refs.filter((r) => r.kind === k).length} of ${model.limits[k]} ${KIND_LABEL[k]}`)
    .join(' · ');
}

/** H12: the type filter and the Favorites toggle combine. */
export function matchesFilter(item: GenItem, f: HistoryFilter): boolean {
  if (f.type !== 'all' && item.type !== f.type) return false;
  return !f.favorites || item.favorite === true;
}
