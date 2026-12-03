// History header (home-a-history.html): title, count, type filter (k-seg) and the Favorites toggle (k-chip). H12.
import { Icon, type IconKey } from '../../shell/icons';
import type { HistoryFilter, TypeFilter } from './types';

const TYPES: ReadonlyArray<{ id: TypeFilter; label: string; icon?: IconKey }> = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Images', icon: 'image' },
  { id: 'video', label: 'Videos', icon: 'film' },
];

export interface HistoryHeaderProps {
  /** Generations in the filtered set (H12). */
  count: number;
  filter: HistoryFilter;
  onFilter(f: HistoryFilter): void;
}

export function HistoryHeader({ count, filter, onFilter }: HistoryHeaderProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
      <div>
        <div className="title">History</div>
        <div className="k-node__sub" data-testid="history-count">
          {count} {count === 1 ? 'generation' : 'generations'} · saved on this computer
        </div>
      </div>
      <span style={{ flex: 1 }} />
      <div className="k-seg" role="group" aria-label="Filter">
        {TYPES.map((t) => {
          const on = filter.type === t.id;
          return (
            <button
              key={t.id}
              className={on ? 'k-seg__item k-seg__item--on' : 'k-seg__item'}
              aria-pressed={on}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}
              onClick={() => onFilter({ ...filter, type: t.id })}
            >
              {t.icon !== undefined ? <Icon name={t.icon} size={14} /> : null}
              {t.label}
            </button>
          );
        })}
      </div>
      <button
        className={filter.favorites ? 'k-chip k-chip--selected' : 'k-chip'}
        aria-pressed={filter.favorites}
        onClick={() => onFilter({ ...filter, favorites: !filter.favorites })}
      >
        <Icon name="star" size={14} />
        Favorites
      </button>
    </div>
  );
}
