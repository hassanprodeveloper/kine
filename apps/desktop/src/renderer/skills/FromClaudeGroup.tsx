// "From Claude Code" group under the Skills list (DL-137 (4), 18 §6): relevant rows with Hide, "Not sorted yet (N)", "N hidden" with Show,
// the availability note and Refresh. New UI with no handoff reference (A-FB4-T04-1): kit controls and the `k-setup` / `k-badge` row classes.
// Skill text comes from files on disk and is drawn as plain text (18 §7).
import type { ReactNode } from 'react';
import { SKILL_MESSAGES } from './SkillEditor';
import { Icon } from '../shell/icons';
import { Button, Disclosure, DisclosureHeader, DisclosurePanel, GridList, GridListItem } from '../ui/kit';
import type { ClaudeSkillRow, ClaudeSkills } from './useClaudeSkills';
import styles from './Skills.module.css';

export const NOT_AVAILABLE_NOTE = 'Claude Code skills folder is not available. Kine skips it and does not ask for access.';

export const UPDATE_TIP = 'The Claude Code copy changed. Delete the Kine copy and add it again to update.';
/** 11 §4 messages for the codes an add can be refused with. */
const REFUSAL: Record<string, string> = {
  ...SKILL_MESSAGES,
  skill_md_missing: 'The folder has no SKILL.md',
  import_too_large: 'The folder is over 5 MB or 50 files',
  import_unsafe: 'The folder contains a link or a path outside it',
  frontmatter_yaml: 'Frontmatter is not valid YAML',
  not_found: 'This skill is no longer in the Claude Code list',
};

function Row({ row, reason, action, refusal }: { row: ClaudeSkillRow; reason: string | null; action: ReactNode; refusal: string | null }) {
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
          {refusal !== null ? (
            <div className="k-setup__sub" role="alert">
              {refusal}
            </div>
          ) : null}
          {row.plugin !== null || row.added ? (
            <div className={styles.badges}>
              {row.plugin !== null ? <span className="k-badge">{row.plugin}</span> : null}
              {row.added ? <span className="k-badge">Added</span> : null}
              {row.added && row.updateAvailable ? (
                <span className="k-badge k-badge--warning" title={UPDATE_TIP}>
                  Update available
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        {action}
      </div>
    </GridListItem>
  );
}

function Rows({ label, rows, action, note, refused }: { label: string; rows: readonly ClaudeSkillRow[]; action?(r: ClaudeSkillRow): ReactNode; note?(r: ClaudeSkillRow): string | null; refused: Readonly<Record<string, string>> }) {
  return (
    <GridList aria-label={label} layout="stack" selectionMode="none" className={styles.list}>
      {rows.map((r) => (
        <Row key={r.id} row={r} reason={note?.(r) ?? null} action={action?.(r)} refusal={r.added || refused[r.id] === undefined ? null : (REFUSAL[refused[r.id] as string] ?? (refused[r.id] as string))} />
      ))}
    </GridList>
  );
}

export function FromClaudeGroup({
  data,
  scanning,
  onRefresh,
  onSetRelevance,
  onAdd,
  refused,
}: {
  data: ClaudeSkills | null;
  scanning: boolean;
  onRefresh(): void;
  onSetRelevance(id: string, override: 'show' | 'hide' | null): void;
  /** `skill.addFromClaude` for these ids. */
  onAdd(ids: string[]): void;
  /** Refusal code per skill id from the last add. */
  refused: Readonly<Record<string, string>>;
}) {
  if (data === null || data.sources.length === 0) return null;
  const relevant = data.skills.filter((s) => s.relevance === 'relevant');
  const pending = data.skills.filter((s) => s.relevance === 'pending');
  const hidden = data.skills.filter((s) => s.relevance === 'hidden');
  const addable = relevant.filter((r) => !r.added);
  const addButton = (r: ClaudeSkillRow): ReactNode =>
    r.added ? null : (
      <Button variant="secondary" size="sm" aria-label={`Add ${r.name} to Kine`} onPress={() => onAdd([r.id])}>
        Add to Kine
      </Button>
    );
  const anyOk = data.sources.some((s) => s.status === 'ok');
  return (
    <section aria-labelledby="from-claude-title" className={styles.group}>
      <div className={styles.groupHead}>
        <h2 id="from-claude-title" className="heading">
          From Claude Code
        </h2>
        <span className={styles.spacer} />
        <Button variant="secondary" size="sm" isDisabled={addable.length === 0} onPress={() => onAdd(addable.map((r) => r.id))}>
          Add all relevant
        </Button>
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
          refused={refused}
          action={(r) => (
            <>
              {addButton(r)}
              <Button variant="secondary" size="sm" aria-label={`Hide ${r.name}`} onPress={() => onSetRelevance(r.id, 'hide')}>
                Hide
              </Button>
            </>
          )}
        />
      ) : null}
      {pending.length > 0 ? (
        <Disclosure className={['react-aria-Disclosure', styles.disc].join(' ')}>
          <DisclosureHeader>{`Not sorted yet (${pending.length})`}</DisclosureHeader>
          <DisclosurePanel className={['react-aria-DisclosurePanel', styles.panel].join(' ')}>
            <Rows label="Not sorted yet" rows={pending} refused={refused} action={addButton} />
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
              refused={refused}
              note={(r) => (r.override === 'hide' ? 'Hidden by you' : r.reason ?? 'Hidden')}
              action={(r) => (
                <>
                  {addButton(r)}
                  <Button variant="secondary" size="sm" aria-label={`Show ${r.name}`} onPress={() => onSetRelevance(r.id, r.override === 'hide' ? null : 'show')}>
                    Show
                  </Button>
                </>
              )}
            />
          </DisclosurePanel>
        </Disclosure>
      ) : null}
    </section>
  );
}
