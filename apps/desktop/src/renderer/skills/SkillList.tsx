// Skills page list (skills-list-editor.html, providers-skills-spec.html "Skill rows"): the kit filter group and one kit GridList item (`k-setup` surface) per skill.
// The drawn "Used for" badge is not built (DL-68 (2)).
import { Icon } from '../shell/icons';
import { GridList, GridListItem, Switch, ToggleButton, ToggleButtonGroup } from '../ui/kit';
import styles from './Skills.module.css';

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
    <ToggleButtonGroup
      aria-label="Filter"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const k = [...keys][0];
        if (k === 'all' || k === 'builtin' || k === 'yours') onChange?.(k);
      }}
      className={styles.filter}
    >
      {FILTERS.map((f) => (
        // Arrow keys move focus in the kit group; focus selects, so arrows switch the filter (A-U3-T02-3).
        <ToggleButton key={f.id} id={f.id} variant="secondary" onFocus={() => (f.id === value ? undefined : onChange?.(f.id))}>
          {f.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

/** One kit GridList item (A-U4-T02-1); it needs a GridList parent. Selection comes from the list. */
export function SkillRow({ row, onToggle }: { row: SkillRowData; onToggle?(name: string, enabled: boolean): void }) {
  return (
    <GridListItem id={row.name} textValue={row.name} className={['k-setup', styles.item].join(' ')} data-skill-row={row.name}>
      <div className="k-setup__row">
        <span className="k-setup__status">
          <Icon name="skills" size={15} />
        </span>
        <div className="k-setup__main">
          <div className="k-setup__title">{row.name}</div>
          <div className="k-setup__sub">{row.description}</div>
          <div className={styles.badges}>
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
        <Switch aria-label={`Use ${row.name}`} isSelected={row.enabled} onChange={(on) => onToggle?.(row.name, on)}>
          {null}
        </Switch>
      </div>
    </GridListItem>
  );
}

export function SkillList({ rows, selectedName, onSelect, onToggle }: { rows: readonly SkillRowData[]; selectedName?: string | null; onSelect?(name: string): void; onToggle?(name: string, enabled: boolean): void }) {
  return (
    <GridList
      aria-label="Skills"
      layout="stack"
      selectionMode="single"
      selectedKeys={selectedName == null ? [] : [selectedName]}
      onSelectionChange={(keys) => {
        const k = [...keys][0];
        if (k !== undefined) onSelect?.(String(k));
      }}
      className={styles.list}
    >
      {rows.map((r) => (
        <SkillRow key={r.name} row={r} {...(onToggle ? { onToggle } : {})} />
      ))}
    </GridList>
  );
}
