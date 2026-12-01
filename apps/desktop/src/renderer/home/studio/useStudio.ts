// Home A data (S5-T11a): the History part. `studio.history` rows (spec 16 §8) as the grid's `GenItem`s, one query per filter (H12).
import { useCallback, useEffect, useState } from 'react';
import type { QueryMap } from '@kine/schema';
import { mediaUrl } from '../../cards/GenerationCard';
import { getKine } from '../../kine';
import { tickerNow } from '../../store/ticker';
import type { GenItem, GenState, HistoryFilter } from './types';

type HistoryRow = QueryMap['studio.history']['result']['items'][number];

/** The Studio library project id in `app-media://p/<studioLibraryId>/<assetId>` (spec 16 §4); A-54. */
export const STUDIO_LIBRARY_ID = '_studio';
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
  return item;
}

export interface StudioHistory {
  items: GenItem[];
  /** The filtered count (H12). */
  total: number;
  filter: HistoryFilter;
  setFilter(f: HistoryFilter): void;
  toggleFavorite(id: string): void;
}

export function useStudioHistory(): StudioHistory {
  const [filter, setFilter] = useState<HistoryFilter>(DEFAULT_FILTER);
  const [data, setData] = useState<{ items: GenItem[]; total: number }>({ items: [], total: 0 });

  const load = useCallback(async (f: HistoryFilter, alive: () => boolean): Promise<void> => {
    try {
      const r = await getKine().query('studio.history', { type: f.type, favorites: f.favorites, limit: PAGE });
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
      void getKine()
        .command('studio.favorite', { takeId: id, favorite })
        .then(() => load(filter, () => true))
        .catch(() => load(filter, () => true));
    },
    [data.items, filter, load],
  );

  return { items: data.items, total: data.total, filter, setFilter, toggleFavorite };
}
