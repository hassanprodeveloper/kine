// History grid, k-hgrid with 4 columns (home-a-history.html). Newest first is the caller's order.
import type { CSSProperties } from 'react';
import { Icon } from '../../shell/icons';
import { Button, GridList, GridListItem } from '../../ui/kit';
import styles from './HistoryGrid.module.css';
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
        <Button size="sm" onPress={() => onReload?.()}>
          <Icon name="refresh" size={15} />
          <span>Retry</span>
        </Button>
      </div>
    );
  }
  return (
    <GridList aria-label="History" layout="grid" selectionMode="none" className={`k-hgrid ${styles.grid}`} style={{ '--cols': 4 } as CSSProperties} data-testid="history-grid">
      {items.map((it) => (
        <GridListItem key={it.id} id={it.id} textValue={it.prompt || it.meta} className={styles.item}>
          <GenCard item={it} busy={busyIds?.has(it.id) === true} onToggleFavorite={onToggleFavorite} onRetry={onRetry} onReport={onReport} />
        </GridListItem>
      ))}
    </GridList>
  );
}
