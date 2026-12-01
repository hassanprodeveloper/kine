// Static view of reference/skills-list-editor.html (1440x900): the list as the live Skills page draws it, "Seedance prompt style" selected,
// and the editor panel as drawn (S6-T16 builds the live editor; the drawn "Used for" field is not built, DL-68 (2)).
import type { CSSProperties } from 'react';
import { PageHead } from '../../providers/DestinationShell';
import { AppShell } from '../../shell/AppShell';
import { Icon } from '../../shell/icons';
import { Sidebar } from '../../shell/Sidebar';
import type { TabSpec } from '../../shell/TitleBar';
import { SKILLS_HELP, SkillFilterBar, SkillList, visibleSkills } from '../../skills/SkillList';
import { REF_PROJECTS } from '../shell-data';
import { PROVIDERS_STATUS } from './providers-frame';
import { S6_SEEDS } from './seed';

const rows = visibleSkills(S6_SEEDS['skills-list-editor']!.skills, 'all');
const noop = (): void => undefined;
const TABS: TabSpec[] = [
  { id: 'skills', label: 'Skills', kind: 'skills' },
  { id: 'card-film', label: 'Card Film', kind: 'project' },
  { id: 'last-ferry', label: 'The Last Ferry', kind: 'project' },
];
const area: CSSProperties = { height: 168 };

export default function SkillsListEditorFixture() {
  const seed = rows.find((r) => r.name === 'Seedance prompt style')!;
  return (
    <AppShell
      titleBar={{ cellWidth: 280, tabs: TABS, activeId: 'skills', onSelect: noop, onClose: noop }}
      banners={[]}
      left={<Sidebar active="skills" projects={REF_PROJECTS} onOpenProject={noop} onNewProject={noop} onImportProject={noop} />}
      status={PROVIDERS_STATUS}
    >
      <div style={{ display: 'flex', height: '100%' }}>
        <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', padding: '40px 48px', boxSizing: 'border-box' }}>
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
          <SkillFilterBar value="all" />
          <SkillList rows={rows} selectedName={seed.name} />
        </div>
        <aside className="k-detail" style={{ flex: 'none' }}>
          <div className="k-inspector__head">
            <span style={{ color: 'var(--text-secondary)' }}>
              <Icon name="skills" size={17} />
            </span>
            <span className="k-inspector__title">Edit skill</span>
            <span className="k-badge k-badge--brand">Yours</span>
          </div>
          <div className="k-section">
            <div className="k-field">
              <label className="k-field__label">Name</label>
              <div className="k-input"><input defaultValue={seed.name} /></div>
            </div>
            <div className="k-field">
              <label className="k-field__label">Description</label>
              <div className="k-input"><input defaultValue="One paragraph, one beat per shot" /></div>
            </div>
            <div className="k-field">
              <label className="k-field__label">Instructions</label>
              <div className="k-input k-input--area"><textarea rows={7} style={area} defaultValue={seed.instructions} /></div>
            </div>
          </div>
          <div style={{ flex: 1 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 16px', borderTop: '1px solid var(--border)' }}>
            <button className="k-btn k-btn--danger k-btn--sm">Delete</button>
            <span style={{ flex: 1 }} />
            <button className="k-btn k-btn--ghost k-btn--sm">Cancel</button>
            <button className="k-btn k-btn--primary k-btn--sm">Save skill</button>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
