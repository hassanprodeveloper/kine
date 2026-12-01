// Skills page (skills-list-editor.html; SK1-SK3): the heading, Import and New skill, the All / Built-in / Yours filter and one row per
// skill from `skill.list`, newest first. The switch applies at once with `skill.setEnabled`. The editor is S6-T16's.
import { useCallback, useEffect, useState } from 'react';
import { getKine } from '../kine';
import { messageOf } from '../home/ProjectList';
import { DestinationShell, PageHead } from '../providers/DestinationShell';
import { Icon } from '../shell/icons';
import { SKILLS_HELP, SkillFilterBar, SkillList, visibleSkills, type SkillFilter, type SkillRowData } from './SkillList';

export default function SkillsScreen() {
  const [rows, setRows] = useState<SkillRowData[] | null>(null);
  const [filter, setFilter] = useState<SkillFilter>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      setRows(await getKine().query('skill.list', {}));
    } catch (e) {
      setRows([]);
      setError(messageOf(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  // SK3: one command, the row flips at once and goes back when the engine refuses.
  const toggle = useCallback(async (name: string, enabled: boolean): Promise<void> => {
    const set = (on: boolean): void => setRows((cur) => (cur === null ? cur : cur.map((r) => (r.name === name ? { ...r, enabled: on } : r))));
    set(enabled);
    setError(null);
    try {
      await getKine().command('skill.setEnabled', { name, enabled });
    } catch (e) {
      set(!enabled);
      setError(messageOf(e));
    }
  }, []);

  const shown = visibleSkills(rows ?? [], filter);
  return (
    <DestinationShell destination="skills">
      <PageHead
        title="Skills"
        text={SKILLS_HELP}
        action={
          <>
            <button className="k-btn k-btn--outline k-btn--sm">
              <Icon name="upload" size={16} />
              Import
            </button>
            <span style={{ width: 8 }} />
            <button className="k-btn k-btn--primary k-btn--sm">
              <Icon name="plus" size={16} />
              New skill
            </button>
          </>
        }
      />
      {error !== null ? (
        <div role="alert" className="body" style={{ color: 'var(--danger)', marginBottom: 12 }}>
          {error}
        </div>
      ) : null}
      <SkillFilterBar value={filter} onChange={setFilter} />
      {rows !== null && shown.length === 0 ? (
        <div className="body" style={{ color: 'var(--text-muted)' }}>
          No skills here.
        </div>
      ) : (
        <SkillList rows={shown} selectedName={selected} onSelect={setSelected} onToggle={(n, on) => void toggle(n, on)} />
      )}
    </DestinationShell>
  );
}
