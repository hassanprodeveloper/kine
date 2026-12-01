// Home variant A content (home-a-history.html, home-a-empty.html): hero, composer, then History or How it works.
// Presentational and prop-driven (MIGRATION.md D2): the caller owns composer, history and filter state.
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
  onNewProject?(): void;
}

export function HomeA({ composer, history, filter, onFilter, countOf, onToggleFavorite, onRetry, onNewProject }: HomeAProps) {
  const filtered = history.filter((g) => matchesFilter(g, filter));
  return (
    <div style={{ maxWidth: 920, margin: '0 auto', padding: '48px 0 40px' }}>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div className="display">What do you want to generate?</div>
        <div className="body-lg" style={{ color: 'var(--text-muted)', marginTop: 6 }}>
          One image or video, no project needed. Use a project when you want a whole film.
        </div>
      </div>
      <Composer {...composer} />
      <div style={{ height: 36 }} />
      {history.length === 0 && filter.type === 'all' && !filter.favorites ? (
        <HowItWorks onNewProject={onNewProject} />
      ) : (
        <>
          <HistoryHeader count={countOf?.(filter, filtered) ?? filtered.length} filter={filter} onFilter={onFilter} />
          <HistoryGrid items={filtered} onToggleFavorite={onToggleFavorite} onRetry={onRetry} />
        </>
      )}
    </div>
  );
}
