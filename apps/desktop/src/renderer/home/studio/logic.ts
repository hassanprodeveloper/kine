// Pure Home A rules (behavior-and-motion.md §2): H1, H3, H5, H12 and the references counter (H4).
import type { OptionSpec } from '@kine/schema';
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

/** U11-T02: the model picker's search. A blank query keeps every group; otherwise a model stays when its name or its provider contains the query (case-insensitive), and a group with no model left is dropped. */
export function filterModelGroups<G extends { provider: string; models: StudioModel[] }>(groups: readonly G[], query: string): readonly G[] {
  const q = query.trim().toLowerCase();
  if (q === '') return groups;
  const providerHit = (g: G): boolean => g.provider.toLowerCase().includes(q);
  return groups
    .map((g) => (providerHit(g) ? g : { ...g, models: g.models.filter((m) => m.name.toLowerCase().includes(q)) }))
    .filter((g) => g.models.length > 0);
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

/** H3: menu rows for the type: provider groups with the selected model checked, then Manage providers last. */
export function modelMenu(models: readonly StudioModel[], type: MediaType, selectedId: string | null) {
  return {
    groups: groupByProvider(models, type).map((g) => ({
      provider: g.provider,
      models: g.models.map((m) => ({ model: m, checked: m.id === selectedId })),
    })),
    last: 'manage-providers' as const,
  };
}

export type OptionValues = Record<string, string | number | boolean>;

function supported(spec: OptionSpec, v: unknown): boolean {
  if (spec.type === 'bool') return typeof v === 'boolean';
  if (spec.type === 'int' || spec.type === 'number') {
    return typeof v === 'number' && (spec.options?.some((o) => o.value === v) === true || ((spec.min === undefined || v >= spec.min) && (spec.max === undefined || v <= spec.max)));
  }
  if (spec.options !== undefined) return spec.options.some((o) => o.value === v);
  return typeof v === 'string';
}

/** H2: values for a model's options. A missing or unsupported value falls back to the default; `changed` lists the labels that changed. */
export function reconcileOptions(specs: readonly OptionSpec[], current: Readonly<Record<string, unknown>>): { values: OptionValues; changed: string[] } {
  const values: OptionValues = {};
  const changed: string[] = [];
  for (const s of specs) {
    const v = current[s.key];
    if (supported(s, v)) values[s.key] = v as string | number | boolean;
    else {
      values[s.key] = s.default as string | number | boolean;
      if (v !== undefined) changed.push(s.label);
    }
  }
  return { values, changed };
}

/** H4: a kind is full when the model's limit for it is reached (no limit listed = none accepted). */
export function kindFull(refs: readonly StudioRef[], model: StudioModel | undefined, kind: RefKind): boolean {
  return refs.filter((r) => r.kind === kind).length >= (model?.limits[kind] ?? 0);
}

const ROLE_OF_TAG = { first: 'first_frame', last: 'last_frame', ref: 'reference' } as const;
/** The composer refs as `studio.generate` references (V13-T01): the tag becomes the role the engine validates. */
export function toPayloadRefs(refs: readonly StudioRef[]): Array<{ assetId: string; role: string }> {
  return refs.map((r) => ({ assetId: r.id, role: ROLE_OF_TAG[r.tag] }));
}

export type SpecControl = 'tiles' | 'select' | 'slider' | 'text';

/** U11-T03: the control a settings-panel section uses for an option spec. */
export function controlFor(spec: OptionSpec): SpecControl {
  if (spec.type === 'string') return 'text';
  const n = spec.options?.length ?? 0;
  if (n > 0) return n <= 7 ? 'tiles' : 'select';
  if ((spec.type === 'int' || spec.type === 'number') && spec.min !== undefined && spec.max !== undefined) return 'slider';
  return 'tiles';
}

/** U11-T03: the specs the settings panel draws. Switches stay on the composer bar. */
export function panelSpecs(specs: readonly OptionSpec[]): OptionSpec[] {
  return specs.filter((s) => s.type !== 'bool');
}

/** U11-T03: the summary chip text, "16:9 · 10 s · 720p": each panel option's label for its current value. */
export function settingsSummary(specs: readonly OptionSpec[], values: Readonly<Record<string, unknown>>, sep = ' · '): string {
  return panelSpecs(specs)
    .map((s) => {
      const v = values[s.key] ?? s.default;
      return s.options?.find((o) => o.value === v)?.label ?? String(v);
    })
    .join(sep);
}

/** U11-T03: width and height of an aspect-ratio value like "16:9"; null for words such as "auto". */
export function ratioGlyph(value: unknown): { w: number; h: number } | null {
  const m = typeof value === 'string' ? /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(value) : null;
  return m === null ? null : { w: Number(m[1]), h: Number(m[2]) };
}

/** U11: drag-to-reorder for the references strip. The moved tiles keep their relative order and land before or after the target. */
export function moveRefs(refs: readonly StudioRef[], keys: readonly string[], target: string, position: 'before' | 'after'): readonly StudioRef[] {
  if (keys.includes(target) || !refs.some((r) => r.id === target)) return refs;
  const moved = refs.filter((r) => keys.includes(r.id));
  const rest = refs.filter((r) => !keys.includes(r.id));
  const at = rest.findIndex((r) => r.id === target) + (position === 'after' ? 1 : 0);
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}
