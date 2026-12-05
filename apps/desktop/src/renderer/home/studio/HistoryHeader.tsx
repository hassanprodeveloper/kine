// History header (home-a-history.html): title, count, type filter (kit ToggleButtonGroup) and the Favorites toggle (kit ToggleButton). H12.
import { Icon, type IconKey } from '../../shell/icons';
import { ToggleButton, ToggleButtonGroup } from '../../ui/kit';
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
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-4)', marginBottom: 'var(--spacing-5)' }}>
      <div>
        <div className="title">History</div>
        <div className="k-node__sub" data-testid="history-count">
          {count} {count === 1 ? 'generation' : 'generations'} · saved on this computer
        </div>
      </div>
      <span style={{ flex: 1 }} />
      <ToggleButtonGroup
        aria-label="Filter"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[filter.type]}
        onSelectionChange={(keys) => {
          const k = [...keys][0];
          if (k === 'all' || k === 'image' || k === 'video') onFilter({ ...filter, type: k });
        }}
      >
        {TYPES.map((t) => (
          <ToggleButton key={t.id} id={t.id} variant="secondary">
            {t.icon !== undefined ? <Icon name={t.icon} size={14} /> : null}
            <span>{t.label}</span>
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <ToggleButton variant="secondary" isSelected={filter.favorites} onChange={(on) => onFilter({ ...filter, favorites: on })}>
        <Icon name="star" size={14} />
        <span>Favorites</span>
      </ToggleButton>
    </div>
  );
}
