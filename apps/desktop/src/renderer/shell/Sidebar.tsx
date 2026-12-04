// Home sidebar (Sidebar.md, NavItem.md; markup from reference/home-a-history.html).
import { useRef, useState, type MouseEvent } from 'react';
import { useDismiss } from '../ui/useDismiss';
import { Icon, type IconKey } from './icons';

export interface SidebarProject {
  id: string;
  name: string;
  /** Right-aligned metadata ("34%", "Done"); null shows none. */
  meta: string | null;
  /** DL-96: the film folder is gone; the row shows a badge and its menu offers Locate…. */
  missing?: boolean;
  /** V17-T15: why the film is paused (`projects.list` `pausedReason`); null or absent when it runs. */
  pausedReason?: string | null;
}

export type Destination = 'home' | 'skills' | 'providers' | 'settings';

export interface SidebarProps {
  active: Destination | null;
  projects: readonly SidebarProject[];
  onDestination?(d: Destination): void;
  onOpenProject(id: string): void;
  onNewProject?(): void;
  onImportProject?(): void;
  /** Row menu actions (A-98, PL-58): an action without a handler is not shown. Rename is inline; trash asks first. */
  onRenameProject?(id: string, name: string): void;
  onTrashProject?(id: string): void;
  /** Export film folder… (DL-101 (4)): the caller picks the folder, then runs `project.exportFolder`. */
  onExportFolder?(id: string): void;
  /** Locate… (DL-96): offered on a missing film; the caller picks the folder, then runs `project.locate`. */
  onLocateProject?(id: string): void;
  /** Resume (C-05): offered on a paused film; the caller sends `project.resume`. */
  onResumeProject?(id: string): void;
}

export interface FilmRowMenuProps {
  name: string;
  onRename?(): void;
  onExportFolder?(): void;
  onLocate?(): void;
  onResume?(): void;
  onTrash?(): void;
}

/** The film row menu (A-98, DL-101 (4), DL-96): only the actions that have a handler. */
export function FilmRowMenu({ name, onRename, onExportFolder, onLocate, onResume, onTrash }: FilmRowMenuProps) {
  const actions = [
    { label: 'Resume', run: onResume },
    { label: 'Locate…', run: onLocate },
    { label: 'Rename film', run: onRename },
    { label: 'Export film folder…', run: onExportFolder },
    { label: 'Move film to trash', run: onTrash },
  ].filter((a) => a.run !== undefined);
  if (actions.length === 0) return null;
  return (
    <div className="k-menu" role="menu" aria-label={`${name} actions`}>
      {actions.map((a) => (
        <button key={a.label} type="button" role="menuitem" className="k-menu__item" onClick={a.run}>
          {a.label}
        </button>
      ))}
    </div>
  );
}

/** Inline rename: Enter saves, Escape cancels. */
export function RenameField({ name, onSave, onCancel }: { name: string; onSave(name: string): void; onCancel(): void }) {
  const [value, setValue] = useState(name);
  return (
    <label className="k-input" style={{ margin: '2px 0' }}>
      <input
        autoFocus
        aria-label="Film name"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
          if (e.key === 'Enter' && value.trim() !== '') onSave(value.trim());
        }}
      />
    </label>
  );
}

/** Confirmation before a film is moved to the trash. */
export function TrashConfirm({ name, onConfirm, onCancel }: { name: string; onConfirm(): void; onCancel(): void }) {
  return (
    <div role="alertdialog" aria-label={`Move ${name} to trash`} className="body" style={{ padding: '6px 12px' }}>
      <div>{`Move “${name}” to the trash?`}</div>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="k-btn k-btn--primary k-btn--sm" onClick={onConfirm}>
          Move to trash
        </button>
      </div>
    </div>
  );
}

const DESTINATIONS: ReadonlyArray<{ id: Destination; label: string; icon: IconKey }> = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'skills', label: 'Skills', icon: 'skills' },
  { id: 'providers', label: 'Providers', icon: 'key' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

const go = (fn: (() => void) | undefined) => (e: MouseEvent): void => {
  e.preventDefault();
  fn?.();
};

/** Approved/total shots as the reference shows them: a percentage, "Done" when every shot is approved. */
export function projectMeta(progress: { approved: number; total: number } | null): string | null {
  if (progress === null || progress.total <= 0) return progress === null ? null : '0%';
  if (progress.approved >= progress.total) return 'Done';
  return `${Math.floor((progress.approved / progress.total) * 100)}%`;
}

export function Sidebar({ active, projects, onDestination, onOpenProject, onNewProject, onImportProject, onRenameProject, onTrashProject, onExportFolder, onLocateProject, onResumeProject }: SidebarProps) {
  const [menu, setMenu] = useState<string | null>(null);
  const [mode, setMode] = useState<{ id: string; kind: 'rename' | 'trash' } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(menuRef, menu !== null, () => setMenu(null));
  return (
    <aside className="k-sidebar" style={{ flex: 'none' }} data-shell="sidebar">
      <label className="k-input k-input--search">
        <Icon name="search" size={16} />
        <input placeholder="Search" aria-label="Search" />
      </label>
      <div style={{ height: 8 }} />
      {DESTINATIONS.map((d) => (
        <a
          key={d.id}
          className={d.id === active ? 'k-nav k-nav--active' : 'k-nav'}
          href="#"
          aria-current={d.id === active ? 'page' : undefined}
          onClick={go(() => onDestination?.(d.id))}
        >
          <Icon name={d.icon} size={17} />
          <span className="k-nav__label">{d.label}</span>
        </a>
      ))}
      <div style={{ height: 1, background: 'var(--border)', margin: '10px -12px 4px' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, height: 32, padding: '0 4px 0 12px', color: 'var(--text-secondary)' }}>
        <Icon name="chevd" size={14} />
        <span className="body-strong" style={{ flex: 1 }}>
          Films
        </span>
        <button className="k-iconbtn" aria-label="Import film" onClick={onImportProject} disabled={onImportProject === undefined}>
          <Icon name="folderplus" size={16} />
        </button>
        <button className="k-iconbtn" aria-label="New film" onClick={onNewProject} disabled={onNewProject === undefined}>
          <Icon name="plus" size={16} />
        </button>
      </div>
      {projects.map((p) => (
        <div key={p.id} style={{ position: 'relative' }} data-film-id={p.id}>
          {mode?.id === p.id && mode.kind === 'rename' ? (
            <RenameField
              name={p.name}
              onCancel={() => setMode(null)}
              onSave={(name) => {
                setMode(null);
                onRenameProject?.(p.id, name);
              }}
            />
          ) : (
            <a
              className="k-nav"
              href="#"
              onClick={go(() => onOpenProject(p.id))}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu(menu === p.id ? null : p.id);
              }}
            >
              <Icon name="film" size={17} />
              <span className="k-nav__label">{p.name}</span>
              {p.missing === true ? <span className="k-nav__meta" data-missing="true">Missing</span> : p.meta !== null ? <span className="k-nav__meta">{p.meta}</span> : null}
            </a>
          )}
          {p.pausedReason != null && mode?.id !== p.id ? (
            <div className="k-nav__meta" data-paused="true" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px 4px 41px' }}>
              <span style={{ flex: 1 }}>{`Paused: ${p.pausedReason}`}</span>
              {onResumeProject === undefined ? null : (
                <button type="button" className="k-btn k-btn--secondary k-btn--sm" aria-label={`Resume ${p.name}`} onClick={() => onResumeProject(p.id)}>
                  Resume
                </button>
              )}
            </div>
          ) : null}
          {mode?.id === p.id && mode.kind === 'trash' ? (
            <TrashConfirm
              name={p.name}
              onCancel={() => setMode(null)}
              onConfirm={() => {
                setMode(null);
                onTrashProject?.(p.id);
              }}
            />
          ) : null}
          {menu === p.id ? (
            <div ref={menuRef} onMouseLeave={() => setMenu(null)}>
              <FilmRowMenu
                name={p.name}
                onResume={p.pausedReason == null || onResumeProject === undefined ? undefined : () => { setMenu(null); onResumeProject(p.id); }}
                onLocate={p.missing !== true || onLocateProject === undefined ? undefined : () => { setMenu(null); onLocateProject(p.id); }}
                onRename={onRenameProject === undefined ? undefined : () => { setMenu(null); setMode({ id: p.id, kind: 'rename' }); }}
                onExportFolder={onExportFolder === undefined ? undefined : () => { setMenu(null); onExportFolder(p.id); }}
                onTrash={onTrashProject === undefined ? undefined : () => { setMenu(null); setMode({ id: p.id, kind: 'trash' }); }}
              />
            </div>
          ) : null}
        </div>
      ))}
    </aside>
  );
}
