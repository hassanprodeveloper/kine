// Skills page list (skills-list-editor.html, providers-skills-spec.html "Skill rows"): the k-seg filter and one `k-setup` row per skill.
// The drawn "Used for" badge is not built (DL-68 (2)).
import { Icon } from '../shell/icons';

/** One `skill.list` row (11 §4). */
export interface SkillRowData {
  name: string;
  description: string;
  instructions: string;
  builtIn: boolean;
  enabled: boolean;
  addedAt: string;
}
export type SkillFilter = 'all' | 'builtin' | 'yours';

export const SKILLS_HELP = 'Reusable instructions Claude Code follows when you pick them for a step.';
export const FILTERS: ReadonlyArray<{ id: SkillFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'builtin', label: 'Built-in' },
  { id: 'yours', label: 'Yours' },
];

/** The skills a filter shows, newest first (Q28): by `addedAt`, a tie keeps the engine's order. */
export function visibleSkills(rows: readonly SkillRowData[], filter: SkillFilter): SkillRowData[] {
  return rows
    .filter((r) => (filter === 'all' ? true : filter === 'builtin' ? r.builtIn : !r.builtIn))
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.addedAt === b.r.addedAt ? a.i - b.i : a.r.addedAt < b.r.addedAt ? 1 : -1))
    .map((x) => x.r);
}

export function SkillFilterBar({ value, onChange }: { value: SkillFilter; onChange?(f: SkillFilter): void }) {
  return (
    <div className="k-seg" role="group" aria-label="Filter" style={{ marginBottom: 16 }}>
      {FILTERS.map((f) => (
        <button key={f.id} className={f.id === value ? 'k-seg__item k-seg__item--on' : 'k-seg__item'} aria-pressed={f.id === value} onClick={() => onChange?.(f.id)}>
          {f.label}
        </button>
      ))}
    </div>
  );
}

export function SkillRow({ row, selected = false, onSelect, onToggle }: { row: SkillRowData; selected?: boolean; onSelect?(name: string): void; onToggle?(name: string, enabled: boolean): void }) {
  return (
    <div className={selected ? 'k-setup k-setup--sel' : 'k-setup'} data-skill-row={row.name} onClick={() => onSelect?.(row.name)}>
      <div className="k-setup__row">
        <span className="k-setup__status">
          <Icon name="skills" size={15} />
        </span>
        <div className="k-setup__main">
          <div className="k-setup__title">{row.name}</div>
          <div className="k-setup__sub">{row.description}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            {row.builtIn ? (
              <span className="k-badge">
                <Icon name="lock" size={12} strokeWidth={2} />
                Built-in
              </span>
            ) : (
              <span className="k-badge k-badge--brand">Yours</span>
            )}
          </div>
        </div>
        <button
          className="k-switch"
          role="switch"
          aria-checked={row.enabled}
          aria-label={`Use ${row.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggle?.(row.name, !row.enabled);
          }}
        />
      </div>
    </div>
  );
}

export function SkillList({ rows, selectedName, onSelect, onToggle }: { rows: readonly SkillRowData[]; selectedName?: string | null; onSelect?(name: string): void; onToggle?(name: string, enabled: boolean): void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {rows.map((r) => (
        <SkillRow key={r.name} row={r} selected={r.name === selectedName} onSelect={onSelect} onToggle={onToggle} />
      ))}
    </div>
  );
}
