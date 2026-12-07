// "From Claude Code" group under the Skills list (DL-137 (4), 18 §6): relevant rows with Hide, "Not sorted yet (N)", "N hidden" with Show,
// the availability note and Refresh. New UI with no handoff reference (A-FB4-T04-1): kit controls and the `k-setup` / `k-badge` row classes.
// Skill text comes from files on disk and is drawn as plain text (18 §7).
import type { ReactNode } from 'react';
import { Icon } from '../shell/icons';
import { Button, Disclosure, DisclosureHeader, DisclosurePanel, GridList, GridListItem } from '../ui/kit';
import type { ClaudeSkillRow, ClaudeSkills } from './useClaudeSkills';
import styles from './Skills.module.css';

export const NOT_AVAILABLE_NOTE = 'Claude Code skills folder is not available. Kine skips it and does not ask for access.';

function Row({ row, reason, action }: { row: ClaudeSkillRow; reason: string | null; action: ReactNode }) {
  return (
    <GridListItem id={row.id} textValue={row.name} className={['k-setup', styles.item].join(' ')} data-claude-skill={row.name}>
      <div className="k-setup__row">
        <span className="k-setup__status">
          <Icon name="skills" size={15} />
        </span>
        <div className="k-setup__main">
          <div className="k-setup__title">{row.name}</div>
          <div className="k-setup__sub">{row.description}</div>
          {reason !== null ? <div className="k-setup__sub">{reason}</div> : null}
          {row.plugin !== null ? (
            <div className={styles.badges}>
              <span className="k-badge">{row.plugin}</span>
            </div>
          ) : null}
        </div>
        {action}
      </div>
    </GridListItem>
  );
}

function Rows({ label, rows, action, note }: { label: string; rows: readonly ClaudeSkillRow[]; action?(r: ClaudeSkillRow): ReactNode; note?(r: ClaudeSkillRow): string | null }) {
  return (
    <GridList aria-label={label} layout="stack" selectionMode="none" className={styles.list}>
      {rows.map((r) => (
        <Row key={r.id} row={r} reason={note?.(r) ?? null} action={action?.(r)} />
      ))}
    </GridList>
  );
}

export function FromClaudeGroup({
  data,
  scanning,
  onRefresh,
  onSetRelevance,
}: {
  data: ClaudeSkills | null;
  scanning: boolean;
  onRefresh(): void;
  onSetRelevance(id: string, override: 'show' | 'hide' | null): void;
}) {
  if (data === null || data.sources.length === 0) return null;
  const relevant = data.skills.filter((s) => s.relevance === 'relevant');
  const pending = data.skills.filter((s) => s.relevance === 'pending');
  const hidden = data.skills.filter((s) => s.relevance === 'hidden');
  const anyOk = data.sources.some((s) => s.status === 'ok');
  return (
    <section aria-labelledby="from-claude-title" className={styles.group}>
      <div className={styles.groupHead}>
        <h2 id="from-claude-title" className="heading">
          From Claude Code
        </h2>
        <span className={styles.spacer} />
        <Button variant="secondary" size="sm" isDisabled={scanning} onPress={onRefresh}>
          {scanning ? 'Refreshing' : 'Refresh'}
        </Button>
      </div>
      {data.sources
        .filter((s) => s.status === 'not_available')
        .map((s) => (
          <div key={s.id} className="body" style={{ color: 'var(--text-muted)' }}>
            {NOT_AVAILABLE_NOTE}
          </div>
        ))}
      {anyOk && data.skills.length === 0 ? (
        <div className="body" style={{ color: 'var(--text-muted)' }}>
          No Claude Code skills found.
        </div>
      ) : null}
      {relevant.length > 0 ? (
        <Rows
          label="From Claude Code"
          rows={relevant}
          action={(r) => (
            <Button variant="secondary" size="sm" aria-label={`Hide ${r.name}`} onPress={() => onSetRelevance(r.id, 'hide')}>
              Hide
            </Button>
          )}
        />
      ) : null}
      {pending.length > 0 ? (
        <Disclosure className={['react-aria-Disclosure', styles.disc].join(' ')}>
          <DisclosureHeader>{`Not sorted yet (${pending.length})`}</DisclosureHeader>
          <DisclosurePanel className={['react-aria-DisclosurePanel', styles.panel].join(' ')}>
            <Rows label="Not sorted yet" rows={pending} />
          </DisclosurePanel>
        </Disclosure>
      ) : null}
      {hidden.length > 0 ? (
        <Disclosure className={['react-aria-Disclosure', styles.disc].join(' ')}>
          <DisclosureHeader>{`${hidden.length} hidden`}</DisclosureHeader>
          <DisclosurePanel className={['react-aria-DisclosurePanel', styles.panel].join(' ')}>
            <Rows
              label="Hidden"
              rows={hidden}
              note={(r) => (r.override === 'hide' ? 'Hidden by you' : r.reason ?? 'Hidden')}
              action={(r) => (
                <Button variant="secondary" size="sm" aria-label={`Show ${r.name}`} onPress={() => onSetRelevance(r.id, r.override === 'hide' ? null : 'show')}>
                  Show
                </Button>
              )}
            />
          </DisclosurePanel>
        </Disclosure>
      ) : null}
    </section>
  );
}
