// Home sidebar (Sidebar.md, NavItem.md; markup from reference/home-a-history.html).
import { useRef, useState, type MouseEvent } from 'react';
import { useDismiss } from '../ui/useDismiss';
import { Icon, type IconKey } from './icons';

export interface SidebarProject {
  id: string;
  name: string;
  /** Right-aligned metadata ("34%", "Done"); null shows none. */
  meta: string | null;
}

export type Destination = 'home' | 'skills' | 'providers' | 'settings';

export interface SidebarProps {
  active: Destination | null;
  projects: readonly SidebarProject[];
  onDestination?(d: Destination): void;
  onOpenProject(id: string): void;
  onNewProject?(): void;
  onImportProject?(): void;
  /** Row menu actions (A-98); an action without a handler is shown disabled. */
  onRenameProject?(id: string): void;
  onExportProject?(id: string): void;
  onTrashProject?(id: string): void;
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

export function Sidebar({ active, projects, onDestination, onOpenProject, onNewProject, onImportProject, onRenameProject, onExportProject, onTrashProject }: SidebarProps) {
  const [menu, setMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(menuRef, menu !== null, () => setMenu(null));
  const ROW_ACTIONS = [
    { label: 'Rename film', run: onRenameProject },
    { label: 'Export film folder', run: onExportProject },
    { label: 'Move film to trash', run: onTrashProject },
  ];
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
            {p.meta !== null ? <span className="k-nav__meta">{p.meta}</span> : null}
          </a>
          {menu === p.id ? (
            <div ref={menuRef} className="k-menu" role="menu" aria-label={`${p.name} actions`} onMouseLeave={() => setMenu(null)}>
              {ROW_ACTIONS.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  role="menuitem"
                  className="k-menu__item"
                  disabled={a.run === undefined}
                  onClick={() => {
                    setMenu(null);
                    a.run?.(p.id);
                  }}
                >
                  {a.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </aside>
  );
}
