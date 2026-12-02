// Home sidebar (Sidebar.md, NavItem.md; markup from reference/home-a-history.html).
import type { MouseEvent } from 'react';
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

export function Sidebar({ active, projects, onDestination, onOpenProject, onNewProject, onImportProject }: SidebarProps) {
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
          Projects
        </span>
        <button className="k-iconbtn" aria-label="Import project" onClick={onImportProject} disabled={onImportProject === undefined}>
          <Icon name="folderplus" size={16} />
        </button>
        <button className="k-iconbtn" aria-label="New project" onClick={onNewProject} disabled={onNewProject === undefined}>
          <Icon name="plus" size={16} />
        </button>
      </div>
      {projects.map((p) => (
        <a key={p.id} className="k-nav" href="#" onClick={go(() => onOpenProject(p.id))}>
          <Icon name="film" size={17} />
          <span className="k-nav__label">{p.name}</span>
          {p.meta !== null ? <span className="k-nav__meta">{p.meta}</span> : null}
        </a>
      ))}
    </aside>
  );
}
