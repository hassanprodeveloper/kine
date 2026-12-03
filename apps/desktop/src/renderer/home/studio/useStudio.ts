// Home A data (S5-T11a): the History part. `studio.history` rows (spec 16 §8) as the grid's `GenItem`s, one query per filter (H12).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CatalogModelsResult, CommandMap, KineClient, QueryMap } from '@kine/schema';
import { mediaUrl } from '../../cards/GenerationCard';
import { getKine } from '../../kine';
import { connectProjectStream } from '../../store/project-stream';
import { kineStore } from '../../store';
import { tickerNow } from '../../store/ticker';
import { kindFull, modelForType, reconcileOptions, setTag, toPayloadRefs, type OptionValues } from './logic';
import type { ComposerProps } from './Composer';
import type { GenItem, GenState, HistoryFilter, MediaType, StudioModel, StudioRef } from './types';

type HistoryRow = QueryMap['studio.history']['result']['items'][number];

/** The Studio library project id in `app-media://p/<studioLibraryId>/<assetId>` (spec 16 §4); A-54. */
export const STUDIO_LIBRARY_ID = '_studio';
const libraryStreams = new WeakMap<object, Promise<`project:${string}`>>();

/** The Studio library's `project:<id>` stream (spec 16 §8): asked once per client from the app-stream `studio.library`. */
export function studioStream(client: Pick<KineClient, 'query'> = getKine()): Promise<`project:${string}`> {
  let p = libraryStreams.get(client);
  if (p === undefined) {
    p = client.query('studio.library', {}).then((r) => `project:${r.projectId}` as const);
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
  if (state === 'ready' && row.posterAssetId !== null) item.poster = `url("${mediaUrl(STUDIO_LIBRARY_ID, row.posterAssetId, 'poster')}") center / cover`;
  if (state === 'ready' && row.modality === 'video' && row.outputAssetId !== null) item.proxySrc = mediaUrl(STUDIO_LIBRARY_ID, row.outputAssetId, 'proxy');
  return item;
}

export interface StudioHistory {
  items: GenItem[];
  /** The filtered count (H12). */
  total: number;
  filter: HistoryFilter;
  setFilter(f: HistoryFilter): void;
  toggleFavorite(id: string): void;
  /** Re-run the current query (after a send). */
  reload(): void;
}

export function useStudioHistory(): StudioHistory {
  const [filter, setFilter] = useState<HistoryFilter>(DEFAULT_FILTER);
  const [data, setData] = useState<{ items: GenItem[]; total: number }>({ items: [], total: 0 });

  const load = useCallback(async (f: HistoryFilter, alive: () => boolean): Promise<void> => {
    try {
      const r = await studioCalls().history(f, PAGE);
      const now = tickerNow();
      if (alive()) setData({ items: r.items.map((row) => toGenItem(row, now)), total: r.total });
    } catch {
      if (alive()) setData({ items: [], total: 0 });
    }
  }, []);

  useEffect(() => {
    let live = true;
    void load(filter, () => live);
    return () => {
      live = false;
    };
  }, [filter, load]);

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

  const reload = useCallback((): void => void load(filter, () => true), [filter, load]);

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

  return { items: data.items, total: data.total, filter, setFilter, toggleFavorite, reload };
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
  return {
    id: m.id,
    name: m.displayName,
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
  onSent(): void;
  onError(message: string): void;
}

/** The live composer (S5-T11b): type, model, options, Refine, prompt and references. H7: send keeps prompt and references. */
export function useStudioComposer({ onSent, onError }: StudioComposerOptions): ComposerProps {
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
      const poster = r.kind === 'audio' ? undefined : `url("${mediaUrl(STUDIO_LIBRARY_ID, r.assetId, 'poster')}") center / cover`;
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
    void studioCalls()
      .generate({ modality: type, modelId, prompt: text, options: values, references: toPayloadRefs(refsRef.current), refine })
      .then(onSent)
      .catch((err: unknown) => onError(err instanceof Error ? err.message : String(err)))
      .finally(() => setSending(false));
  }, [prompt, sending, modelId, type, values, refine, onSent, onError]);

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
    prompt,
    onPrompt: setPrompt,
    refine,
    onRefine: () => setRefine((r) => !r),
    showSkills: true,
    onSend: send,
    canSend: !sending && prompt.trim() !== '' && modelId !== null,
  };
}
