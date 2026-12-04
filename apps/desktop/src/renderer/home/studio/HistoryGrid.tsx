// History grid, k-hgrid with 4 columns (home-a-history.html). Newest first is the caller's order.
import type { CSSProperties } from 'react';
import { Icon } from '../../shell/icons';
import { GenCard } from './GenCard';
import type { GenItem } from './types';

export interface HistoryGridProps {
  items: readonly GenItem[];
  onToggleFavorite?(id: string): void;
  onRetry?(id: string): void;
  busyIds?: ReadonlySet<string>;
  onReport?(id: string): void;
  /** The history query failed: an alert with Retry replaces the grid (A-V17-T14-2: nearest pattern is the card's k-gen__error line). */
  error?: boolean;
  onReload?(): void;
}

export function HistoryGrid({ items, onToggleFavorite, onRetry, busyIds, onReport, error, onReload }: HistoryGridProps) {
  if (error === true && items.length === 0) {
    return (
      <div className="k-gen__error" role="alert" data-testid="history-error">
        <Icon name="alert" size={13} />
        <span>Could not load your history.</span>
        <button className="k-btn k-btn--outline k-btn--sm" onClick={() => onReload?.()}>
          <Icon name="refresh" size={15} />
          Retry
        </button>
      </div>
    );
  }
  return (
    <div className="k-hgrid" style={{ '--cols': 4 } as CSSProperties} data-testid="history-grid">
      {items.map((it) => (
        <GenCard key={it.id} item={it} busy={busyIds?.has(it.id) === true} onToggleFavorite={onToggleFavorite} onRetry={onRetry} onReport={onReport} />
      ))}
    </div>
  );
}
