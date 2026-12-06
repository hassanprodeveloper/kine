// Home A data (S5-T11a): the History part. `studio.history` rows (spec 16 §8) as the grid's `GenItem`s, one query per filter (H12).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { CatalogModelsResult, CommandMap, KineClient, QueryMap } from '@kine/schema';
import { mediaUrl } from '../../cards/GenerationCard';
import { getKine } from '../../kine';
import { connectProjectStream } from '../../store/project-stream';
import { kineStore } from '../../store';
import { selectStudioTakes } from '../../store/studio-stream';
import { tickerNow } from '../../store/ticker';
import { kindFull, modelForType, moveRefs, reconcileOptions, setTag, toPayloadRefs, type OptionValues } from './logic';
import type { ComposerProps } from './Composer';
import type { GenItem, GenState, HistoryFilter, MediaType, StudioModel, StudioRef } from './types';

type HistoryRow = QueryMap['studio.history']['result']['items'][number];

/** The Studio library project id in `app-media://p/<studioLibraryId>/<assetId>` (spec 16 §4); A-54. */
export const STUDIO_LIBRARY_ID = '_studio';
/** The library's real project id (a ULID, 16 §4), learned from `studio.library`. `app-media` resolves a project by that id, so `_studio` alone 404s;
 *  it stays only as the value before the first answer (the stub engines in the fixtures answer with their own id). */
let libraryProjectId = STUDIO_LIBRARY_ID;
export const studioLibraryId = (): string => libraryProjectId;
const libraryStreams = new WeakMap<object, Promise<`project:${string}`>>();

/** The Studio library's `project:<id>` stream (spec 16 §8): asked once per client from the app-stream `studio.library`. */
export function studioStream(client: Pick<KineClient, 'query'> = getKine()): Promise<`project:${string}`> {
  let p = libraryStreams.get(client);
  if (p === undefined) {
    p = client.query('studio.library', {}).then((r) => {
      libraryProjectId = r.projectId;
      return `project:${r.projectId}` as const;
    });
    p.catch(() => libraryStreams.delete(client));
    libraryStreams.set(client, p);
  }
  return p;
}

/** Every Home studio call, on the library stream. */
export function studioCalls(client: KineClient = getKine()) {
  return {
    history: async (f: HistoryFilter, limit: number) => client.query('studio.history', { type: f.type, favorites: f.favorites, limit }, await studioStream(client)),
    favorite: async (takeId: string, favorite: boolean) => client.command('studio.favorite', { takeId, favorite }, await studioStream(client)),
    attach: async (path?: string) => client.command('studio.attach', path === undefined ? { source: 'file' } : { source: 'file', path }, await studioStream(client)),
    retry: async (takeId: string) => client.command('studio.retry', { takeId }, await studioStream(client)),
    generate: async (payload: CommandMap['studio.generate']['payload']) => client.command('studio.generate', payload, await studioStream(client)),
  };
}

/** One page: the query's cap. */
const PAGE = 60;
const DEFAULT_FILTER: HistoryFilter = { type: 'all', favorites: false };

const STATE: Record<HistoryRow['status'], GenState> = {
  waiting: 'waiting',
  submitting: 'submitting',
  generating: 'generating',
  downloading: 'downloading',
  ready: 'ready',
  failed: 'failed',
  paused: 'paused',
  unknown: 'unknown',
  cancelled: 'failed',
  lost: 'unknown',
};

/** "Just now", "12 min ago", "1 h ago", "Yesterday", then the date. */
export function relativeTime(at: number, now: number): string {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  if (h < 48) return 'Yesterday';
  return new Date(at).toLocaleDateString();
}

export function toGenItem(row: HistoryRow, now: number): GenItem {
  const state = STATE[row.status];
  const item: GenItem = {
    id: row.takeId,
    state,
    type: row.modality,
    prompt: row.promptHead,
    meta: row.modelId,
    time: relativeTime(row.createdAt, now),
    favorite: row.favorite,
  };
  if (state === 'ready' && row.posterAssetId !== null) item.poster = `url("${mediaUrl(studioLibraryId(), row.posterAssetId, 'poster')}") center / cover`;
  if (state === 'ready' && row.modality === 'video' && row.outputAssetId !== null) item.proxySrc = mediaUrl(studioLibraryId(), row.outputAssetId, 'proxy');
  return item;
}

/** Terminal states: one history re-query fetches what a patch lacks (poster, duration, reason). */
const TERMINAL = new Set<GenState>(['ready', 'failed']);

interface TakePatch {
  status?: HistoryRow['status'];
}

/**
 * H9: overlay the live `takes` patches (`take.upserted` on the library stream) on the queried cards: no query per event.
 * A patch changes the card's state in place; a card that reaches a terminal state is re-queried once (see `useStudioHistory`).
 */
export function mergeTakePatches(items: readonly GenItem[], takes: Record<string, unknown>): GenItem[] {
  return items.map((it) => {
    const patch = takes[it.id] as TakePatch | undefined;
    if (patch?.status === undefined) return it;
    const state = STATE[patch.status];
    if (state === it.state) return it;
    // A ready card keeps its queried poster only when it was ready already; a fresh ready card waits for the re-query.
    return { ...it, state };
  });
}

/** A retry refusal on the card's alert line (G9); `busy` ids are in flight. */
export function withRetryErrors(items: readonly GenItem[], errors: Readonly<Record<string, string>>): GenItem[] {
  return items.map((it) => (errors[it.id] === undefined ? it : { ...it, reason: errors[it.id] }));
}

export interface StudioHistory {
  items: GenItem[];
  /** The filtered count (H12). */
  total: number;
  filter: HistoryFilter;
  setFilter(f: HistoryFilter): void;
  toggleFavorite(id: string): void;
  /** Re-run the current query (after a send). Resolves when the grid holds the result. */
  reload(): Promise<void>;
  /** The last history query failed: show the alert, not the empty state. */
  error: boolean;
  /** Local pending cards (H7); the returned function drops the card. */
  addPending(item: GenItem): () => void;
  /** `studio.retry {takeId}` once per click; a refusal shows on the card. */
  retry(id: string): void;
  busy: ReadonlySet<string>;
}

/** The pending card shown before `studio.generate` resolves (H7): its prompt, model and status "Queued" (A-V17-T14-1). */
export function pendingItem(localId: string, prompt: string, modelName: string, type: MediaType, now: number): GenItem {
  return { id: localId, state: 'waiting', type, prompt, meta: modelName, time: relativeTime(now, now) };
}

/** The send flow (H7): pending card first, replaced by the history reload on the result, removed on refusal. */
export async function runGenerate(opts: {
  payload: CommandMap['studio.generate']['payload'];
  generate(payload: CommandMap['studio.generate']['payload']): Promise<unknown>;
  pending?: GenItem;
  onPending?(item: GenItem): () => void;
  onSent(): void | Promise<void>;
  onError(message: string): void;
}): Promise<void> {
  const drop = opts.pending !== undefined ? opts.onPending?.(opts.pending) : undefined;
  try {
    await opts.generate(opts.payload);
  } catch (err) {
    drop?.();
    opts.onError(err instanceof Error ? err.message : String(err));
    return;
  }
  try {
    await opts.onSent();
  } finally {
    drop?.();
  }
}

export function useStudioHistory(): StudioHistory {
  const [filter, setFilter] = useState<HistoryFilter>(DEFAULT_FILTER);
  const [data, setData] = useState<{ items: GenItem[]; total: number }>({ items: [], total: 0 });
  const [error, setError] = useState(false);
  const [pending, setPending] = useState<GenItem[]>([]);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [retryErrors, setRetryErrors] = useState<Record<string, string>>({});
  const takes = useStore(kineStore, selectStudioTakes);
  const requeried = useRef(new Set<string>());

  const load = useCallback(async (f: HistoryFilter, alive: () => boolean): Promise<void> => {
    try {
      const r = await studioCalls().history(f, PAGE);
      const now = tickerNow();
      if (alive()) {
        setData({ items: r.items.map((row) => toGenItem(row, now)), total: r.total });
        setError(false);
      }
    } catch {
      if (alive()) {
        setData({ items: [], total: 0 });
        setError(true);
      }
    }
  }, []);

  useEffect(() => {
    let live = true;
    void load(filter, () => live);
    return () => {
      live = false;
    };
  }, [filter, load]);

  const merged = useMemo(() => mergeTakePatches(data.items, takes), [data.items, takes]);

  // A card that a patch moved to ready or failed is queried once for its poster, duration and reason.
  useEffect(() => {
    let need = false;
    for (const it of merged) {
      const queried = data.items.find((g) => g.id === it.id);
      const key = `${it.id}:${it.state}`;
      if (queried !== undefined && queried.state !== it.state && TERMINAL.has(it.state) && !requeried.current.has(key)) {
        requeried.current.add(key);
        need = true;
      }
    }
    if (need) void load(filter, () => true);
  }, [merged, data.items, filter, load]);

  const toggleFavorite = useCallback(
    (id: string): void => {
      const cur = data.items.find((g) => g.id === id);
      if (cur === undefined) return;
      const favorite = cur.favorite !== true;
      setData((d) => ({ ...d, items: d.items.map((g) => (g.id === id ? { ...g, favorite } : g)) }));
      void studioCalls()
        .favorite(id, favorite)
        .then(() => load(filter, () => true))
        .catch(() => load(filter, () => true));
    },
    [data.items, filter, load],
  );

  const reload = useCallback((): Promise<void> => load(filter, () => true), [filter, load]);

  const addPending = useCallback((item: GenItem): (() => void) => {
    setPending((p) => [item, ...p]);
    return () => setPending((p) => p.filter((x) => x.id !== item.id));
  }, []);

  const busyRef = useRef(new Set<string>());
  const retry = useCallback(
    (id: string): void => {
      if (busyRef.current.has(id)) return;
      busyRef.current.add(id);
      setBusy(new Set(busyRef.current));
      setRetryErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== id)));
      void studioCalls()
        .retry(id)
        .then(() => load(filter, () => true))
        .catch((err: unknown) => setRetryErrors((e) => ({ ...e, [id]: err instanceof Error ? err.message : String(err) })))
        .finally(() => {
          busyRef.current.delete(id);
          setBusy(new Set(busyRef.current));
        });
    },
    [filter, load],
  );

  // The Home renderer subscribes to the library stream at startup (spec 16 §8): attempt and take events reload the grid.
  useEffect(() => {
    let dispose: (() => void) | undefined;
    let live = true;
    void studioStream()
      .then((stream) => {
        if (!live) return;
        const conn = connectProjectStream(getKine(), kineStore, stream.slice('project:'.length));
        dispose = conn.dispose;
      })
      .catch(() => undefined);
    return () => {
      live = false;
      dispose?.();
    };
  }, []);

  const items = useMemo(() => [...pending, ...withRetryErrors(merged, retryErrors)], [pending, merged, retryErrors]);
  return { items, total: data.total + pending.length, filter, setFilter, toggleFavorite, reload, error, addPending, retry, busy };
}

const PROVIDER_NAME: Record<string, string> = { byteplus: 'BytePlus', kling: 'Kling', minimax: 'MiniMax', openai: 'OpenAI', google: 'Google' };

type CatalogModel = CatalogModelsResult['models'][number];

/** A manifest as a menu row (H3): "Video · 15 s · 1080p" under the name; frames and reference limits from the capabilities. */
export function toStudioModel(m: CatalogModel, specs: StudioModel['specs']): StudioModel {
  const d = m.capabilities.durations;
  const res = m.capabilities.resolutions;
  const sub = [m.modality === 'video' ? 'Video' : 'Image', d !== null && m.modality === 'video' ? `${d.max} s` : null, res.length > 0 ? res[res.length - 1] : null].filter((x) => x !== null).join(' · ');
  const r = m.capabilities.refs;
  const limits: StudioModel['limits'] = {};
  if (r.images > 0) limits.image = r.images;
  if (r.videos > 0) limits.video = r.videos;
  if (r.audios > 0) limits.audio = r.audios;
  const facts: NonNullable<StudioModel['facts']> = {};
  if (res.length > 0) facts.resolution = res[res.length - 1]!;
  if (d !== null && m.modality === 'video') facts.duration = d.min === d.max ? `${d.max}s` : `${d.min}-${d.max}s`;
  return {
    id: m.id,
    name: m.displayName,
    facts,
    provider: PROVIDER_NAME[m.provider] ?? m.provider,
    type: m.modality,
    sub,
    frames: { first: m.capabilities.frames.first, last: m.capabilities.frames.last },
    limits,
    options: [],
    ...(specs !== undefined ? { specs } : {}),
  };
}

/** Models of providers with a saved key (H3), from `catalog.models`. */
export function usableModels(c: CatalogModelsResult): StudioModel[] {
  const ok = new Set(c.availability.filter((a) => a.available).map((a) => a.modelId));
  return c.models.filter((m) => ok.has(m.id)).map((m) => toStudioModel(m, c.optionSpecs[m.id]));
}

export interface StudioComposerOptions {
  onSent(): void | Promise<void>;
  onError(message: string): void;
  /** Adds the pending card (H7); returns the function that drops it. */
  onPending?(item: GenItem): () => void;
}

/** The live composer (S5-T11b): type, model, options, Refine, prompt and references. H7: send keeps prompt and references. */
export function useStudioComposer({ onSent, onError, onPending }: StudioComposerOptions): ComposerProps {
  const [models, setModels] = useState<readonly StudioModel[]>([]);
  const [type, setType] = useState<MediaType>('video');
  const [modelId, setModelId] = useState<string | null>(null);
  const [values, setValues] = useState<OptionValues>({});
  const [refine, setRefine] = useState(false);
  const [refs, setRefs] = useState<StudioRef[]>([]);
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [limitHit, setLimitHit] = useState(false);
  const refsRef = useRef<StudioRef[]>([]);
  refsRef.current = refs;
  const modelRef = useRef<StudioModel | undefined>(undefined);
  modelRef.current = models.find((m) => m.id === modelId);

  const choose = useCallback((list: readonly StudioModel[], id: string | null, current: OptionValues): void => {
    setModelId(id);
    setValues(reconcileOptions(list.find((m) => m.id === id)?.specs ?? [], current).values);
  }, []);

  useEffect(() => {
    let live = true;
    void getKine()
      .query('catalog.models', {})
      .then((c) => {
        if (!live) return;
        const list = usableModels(c);
        setModels(list);
        choose(list, modelForType(list, null, 'video'), {});
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [choose]);

  /** H4: copy one file into the library (`studio.attach`; no path opens the host picker, A-56); a full kind blocks the tile. */
  const attach = useCallback(async (path?: string): Promise<void> => {
    try {
      const r = await studioCalls().attach(path);
      if (r === null) return;
      if (kindFull(refsRef.current, modelRef.current, r.kind)) return setLimitHit(true);
      setLimitHit(false);
      // An image tile shows the file itself (an attached image has no derived poster); a video tile its poster. `cover` fills the tile.
      const poster = r.kind === 'audio' ? undefined : r.kind === 'image' ? `url("app-media://p/${studioLibraryId()}/${r.assetId}?v=original") center / cover no-repeat` : `url("${mediaUrl(studioLibraryId(), r.assetId, 'poster')}") center / cover no-repeat`;
      const next: StudioRef = { id: r.assetId, kind: r.kind, tag: 'ref', ...(poster !== undefined ? { poster } : {}) };
      refsRef.current = [...refsRef.current, next];
      setRefs(refsRef.current);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  }, [onError]);

  const addRef = useCallback((): void => void attach(), [attach]);
  /** Drag-drop (H4): the preload resolves each File's path; an empty path (not on disk) is skipped. Files go one after another so the limit sees the earlier ones. */
  const dropFiles = useCallback(
    (files: readonly File[]): void => {
      const paths = files.map((f) => window.kine.getPathForFile?.(f) ?? '').filter((p) => p !== '');
      void paths.reduce((p, path) => p.then(() => attach(path)), Promise.resolve());
    },
    [attach],
  );

  const send = useCallback((): void => {
    const text = prompt.trim();
    if (sending || text === '' || modelId === null) return;
    setSending(true);
    // The prompt and references stay after send (H7); the card appears through the history reload.
    const now = tickerNow();
    void runGenerate({
      payload: { modality: type, modelId, prompt: text, options: values, references: toPayloadRefs(refsRef.current), refine },
      generate: studioCalls().generate,
      pending: pendingItem(`pending-${now}-${Math.random().toString(36).slice(2)}`, text, modelRef.current?.name ?? modelId, type, now),
      onPending,
      onSent,
      onError,
    }).finally(() => setSending(false));
  }, [prompt, sending, modelId, type, values, refine, onSent, onError, onPending]);

  return {
    type,
    onType: (t) => {
      setType(t);
      choose(models, modelForType(models, modelId, t), values);
    },
    models,
    modelId,
    onModel: (id) => choose(models, id, values),
    options: values,
    onOption: (key, value) => setValues((v) => ({ ...v, [key]: value })),
    refs,
    limitHit,
    onAddRef: addRef,
    onDropFiles: dropFiles,
    onRemoveRef: (id) => {
      setLimitHit(false);
      setRefs((r) => r.filter((x) => x.id !== id));
    },
    onTagRef: (id, tag) => setRefs((r) => setTag(r, id, tag)),
    onReorderRefs: (keys, target, position) => setRefs((r) => [...moveRefs(r, keys, target, position)]),
    prompt,
    onPrompt: setPrompt,
    refine,
    onRefine: () => setRefine((r) => !r),
    showSkills: true,
    onSend: send,
    canSend: !sending && prompt.trim() !== '' && modelId !== null,
  };
}
