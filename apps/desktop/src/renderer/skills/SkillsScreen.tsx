// Skills page (skills-list-editor.html; SK1-SK3): the heading, Import and New skill, the All / Built-in / Yours filter and one row per
// skill from `skill.list`, newest first. The switch applies at once with `skill.setEnabled`. The editor panel (SK2, SK4) saves with
// `skill.save` only on Save skill; Delete confirms first, then `skill.delete`; a built-in opens read-only with `skill.duplicate`.
import { useCallback, useEffect, useState } from 'react';
import { getKine } from '../kine';
import { messageOf } from '../home/ProjectList';
import { DestinationShell, PageHead } from '../providers/DestinationShell';
import { Icon } from '../shell/icons';
import { Button } from '../ui/kit';
import { FromClaudeGroup } from './FromClaudeGroup';
import { useClaudeSkills } from './useClaudeSkills';
import { DeleteSkillDialog } from './DeleteSkillDialog';
import { SkillEditor, fieldError, type FieldError, type SkillDraft } from './SkillEditor';
import { SKILLS_HELP, SkillFilterBar, SkillList, visibleSkills, type SkillFilter, type SkillRowData } from './SkillList';

const IMPORT_CODES: Record<string, 1> = { skill_md_missing: 1, import_too_large: 1, import_unsafe: 1, name_taken: 1, name_format: 1, description_length: 1, xml_tags: 1, frontmatter_yaml: 1 };

export default function SkillsScreen() {
  const [rows, setRows] = useState<SkillRowData[] | null>(null);
  const [filter, setFilter] = useState<SkillFilter>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [fieldErr, setFieldErr] = useState<FieldError | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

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
  const claude = useClaudeSkills(setError, () => void load());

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

  // One editor action: a refusal with an 11 §4 code shows under its field, any other refusal on the page.
  const run = useCallback(async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(null);
    setFieldErr(null);
    try {
      await fn();
    } catch (e) {
      const code = (e as { providerCode?: string }).providerCode;
      if (code !== undefined && code in { name_format: 1, name_taken: 1, description_length: 1, xml_tags: 1 }) setFieldErr(fieldError(code));
      else setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }, []);
  const choose = (name: string | null, isNew = false): void => {
    setSelected(name);
    setCreating(isNew);
    setFieldErr(null);
    setConfirmDelete(false);
  };
  const save = (d: SkillDraft): void =>
    void run(async () => {
      const previousName = creating || selected === null || selected === d.name ? undefined : selected;
      const r = await getKine().command('skill.save', { name: d.name, description: d.description, instructions: d.instructions, ...(previousName !== undefined ? { previousName } : {}) });
      await load();
      choose(r.name);
    });
  const remove = (): void =>
    void run(async () => {
      if (selected === null) return;
      await getKine().command('skill.delete', { name: selected });
      await load();
      choose(null);
    });
  const duplicate = (): void =>
    void run(async () => {
      if (selected === null) return;
      const r = await getKine().command('skill.duplicate', { name: selected });
      await load();
      setFilter('all');
      choose(r.name);
    });
  // SK5: the host folder picker, then one `skill.import`. Cancel sends nothing; a refusal is a banner and writes nothing.
  const importFolder = (): void => {
    setBanner(null);
    void run(async () => {
      const { path } = await getKine().command('app.pickDirectory', {});
      if (path === null) return;
      try {
        const r = await getKine().command('skill.import', { path });
        await load();
        setFilter('all');
        choose(r.name);
      } catch (e) {
        const code = (e as { providerCode?: string }).providerCode;
        if (code === undefined || !(code in IMPORT_CODES)) throw e;
        setBanner(messageOf(e));
      }
    });
  };
  const current = rows?.find((r) => r.name === selected) ?? null;
  const editing = creating || current !== null;
  const shown = visibleSkills(rows ?? [], filter);
  return (
    <DestinationShell
      destination="skills"
      aside={
        editing ? (
          <SkillEditor
            key={creating ? '\u0000new' : `${current?.name}:${current?.description}:${current?.instructions}`}
            skill={creating ? null : current}
            busy={busy}
            error={fieldErr}
            onSave={save}
            onCancel={() => (creating ? choose(null) : setFieldErr(null))}
            onDelete={() => setConfirmDelete(true)}
            onDuplicate={duplicate}
          />
        ) : undefined
      }
    >
      <PageHead
        title="Skills"
        text={SKILLS_HELP}
        action={
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-2)', flex: 'none' }}>
            <Button variant="secondary" size="sm" isDisabled={busy} onPress={importFolder}>
              <Icon name="upload" size={16} />
              <span>Import</span>
            </Button>
            <Button variant="primary" size="sm" onPress={() => choose(null, true)}>
              <Icon name="plus" size={16} />
              <span>New skill</span>
            </Button>
          </div>
        }
      />
      {banner !== null ? (
        <div role="alert" data-testid="import-banner" className="k-banner k-banner--danger" style={{ marginBottom: 'var(--spacing-3)' }}>
          <span className="k-banner__text">{banner}</span>
        </div>
      ) : null}
      {error !== null ? (
        <div role="alert" className="body" style={{ color: 'var(--danger)', marginBottom: 'var(--spacing-3)' }}>
          {error}
        </div>
      ) : null}
      <SkillFilterBar value={filter} onChange={setFilter} />
      {rows !== null && shown.length === 0 ? (
        <div className="body" style={{ color: 'var(--text-muted)' }}>
          No skills here.
        </div>
      ) : (
        <SkillList rows={shown} selectedName={selected} onSelect={(n) => choose(n)} onToggle={(n, on) => void toggle(n, on)} />
      )}
      {filter === 'all' ? <FromClaudeGroup data={claude.data} scanning={claude.scanning} onRefresh={claude.refresh} onSetRelevance={claude.setRelevance} onAdd={claude.add} refused={claude.refused} /> : null}
      {confirmDelete && selected !== null ? <DeleteSkillDialog name={selected} busy={busy} onCancel={() => setConfirmDelete(false)} onConfirm={() => { setConfirmDelete(false); remove(); }} /> : null}
    </DestinationShell>
  );
}
