// Home variant A content (home-a-history.html, home-a-empty.html): hero, composer, then History or How it works.
// Presentational and prop-driven (MIGRATION.md D2): the caller owns composer, history and filter state.
import type { ReactNode } from 'react';
import { Composer, type ComposerProps } from './Composer';
import { HistoryGrid } from './HistoryGrid';
import { HistoryHeader } from './HistoryHeader';
import { HowItWorks } from './HowItWorks';
import { matchesFilter } from './logic';
import type { GenItem, HistoryFilter } from './types';

export interface HomeAProps {
  composer: ComposerProps;
  history: readonly GenItem[];
  filter: HistoryFilter;
  onFilter(f: HistoryFilter): void;
  /** Count text for a filter (H12); defaults to the number of matching items. */
  countOf?(f: HistoryFilter, filtered: readonly GenItem[]): number;
  onToggleFavorite?(id: string): void;
  onRetry?(id: string): void;
  busyIds?: ReadonlySet<string>;
  /** The history query failed (shows the alert, not How it works). */
  historyError?: boolean;
  onReloadHistory?(): void;
  onReport?(id: string): void;
  /** Shown between the history header and the grid (the DL-99 report panel). */
  reportPanel?: ReactNode;
  onNewProject?(): void;
}

export function HomeA({ composer, history, filter, onFilter, countOf, onToggleFavorite, onRetry, busyIds, historyError, onReloadHistory, onReport, reportPanel, onNewProject }: HomeAProps) {
  const filtered = history.filter((g) => matchesFilter(g, filter));
  return (
    <div style={{ maxWidth: 920, margin: '0 auto', padding: '48px 0 40px' }}>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div className="display">What do you want to generate?</div>
        <div className="body-lg" style={{ color: 'var(--text-muted)', marginTop: 6 }}>
          One image or video, no film needed. Use a film when you want a whole story.
        </div>
      </div>
      <Composer {...composer} />
      <div style={{ height: 36 }} />
      {history.length === 0 && historyError !== true && filter.type === 'all' && !filter.favorites ? (
        <HowItWorks onNewProject={onNewProject} />
      ) : (
        <>
          <HistoryHeader count={countOf?.(filter, filtered) ?? filtered.length} filter={filter} onFilter={onFilter} />
          {reportPanel}
          <HistoryGrid items={filtered} onToggleFavorite={onToggleFavorite} onRetry={onRetry} busyIds={busyIds} onReport={onReport} error={historyError} onReload={onReloadHistory} />
        </>
      )}
    </div>
  );
}
