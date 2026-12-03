// History grid, k-hgrid with 4 columns (home-a-history.html). Newest first is the caller's order.
import type { CSSProperties } from 'react';
import { GenCard } from './GenCard';
import type { GenItem } from './types';

export interface HistoryGridProps {
  items: readonly GenItem[];
  onToggleFavorite?(id: string): void;
  onRetry?(id: string): void;
  onReport?(id: string): void;
}

export function HistoryGrid({ items, onToggleFavorite, onRetry, onReport }: HistoryGridProps) {
  return (
    <div className="k-hgrid" style={{ '--cols': 4 } as CSSProperties} data-testid="history-grid">
      {items.map((it) => (
        <GenCard key={it.id} item={it} onToggleFavorite={onToggleFavorite} onRetry={onRetry} onReport={onReport} />
      ))}
    </div>
  );
}
