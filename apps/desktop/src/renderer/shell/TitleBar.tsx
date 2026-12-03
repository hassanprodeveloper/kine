// Title bar (app-shell.md, TitleTab.md; markup from reference/home-a-history.html and canvas-app-view.html).
import { useEffect, useState, type KeyboardEvent } from 'react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { closeTab, switchTab } from '../store/tabs';
import mark from '../assets/brand/kine-icon.svg';
import { Icon, type IconKey } from './icons';

export interface TabSpec {
  id: string;
  label: string;
  /** Home, Providers and Skills are destination tabs: first (G6), never closable, labelled with the destination (rule 7); every project tab is closable. */
  kind: 'home' | 'project' | 'providers' | 'skills' | 'settings';
}

export interface TitleBarProps {
  /** Width of the sidebar's title cell: 280 on Home (layout-sidebar), 240 on a project tab (canvas-app-view.html). */
  cellWidth: number;
  tabs: readonly TabSpec[];
  activeId: string;
  onSelect(id: string): void;
  onClose(id: string): void;
  /** DL-82: the panel toggles at the ends of the tab strip; absent on screens without collapsible panels. */
  panels?: {
    outlineShown: boolean;
    /** DL-90: the right toggle is not rendered while there is nothing for the right slot to show (no selection). */
    rightVisible: boolean;
    rightShown: boolean;
    onToggleOutline(): void;
    onToggleRight(): void;
  };
}

const TAB_ICON: Record<TabSpec['kind'], IconKey> = { home: 'home', project: 'film', providers: 'key', skills: 'skills', settings: 'settings' };

const activate = (e: KeyboardEvent, fn: () => void): void => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    e.stopPropagation();
    fn();
  }
};

/** The no-tabs bar of the setup (setup-a1-welcome.html): window controls and the Kine mark, one cell, no sidebar divider. */
export function PlainTitleBar() {
  return (
    <div
      data-drag-region=""
      data-shell="titlebar"
      style={{ height: 'var(--layout-titlebar)', flex: 'none', display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px', background: 'var(--surface-sidebar)', borderBottom: '1px solid var(--border)' }}
    >
      <span aria-hidden="true" style={{ width: 12, height: 12 }} />
      <span aria-hidden="true" style={{ width: 12, height: 12 }} />
      <span aria-hidden="true" style={{ width: 12, height: 12 }} />
      <span
        // kine-allow: ref setup-a1-welcome.html (600 14px/20px has no exact type class)
        style={{ marginLeft: 10, display: 'flex', alignItems: 'center', gap: 8, font: '600 14px/20px var(--font-sans)' }}
      >
        <img src={mark} alt="" width={18} height={18} style={{ flex: 'none' }} />
        Kine
      </span>
    </div>
  );
}

/** V14-T14: the opened films as tabs after the destination tab; they come from the store, so every screen shows them. */
function useFilmTabs(): { openTabs: string[]; names: Record<string, string> } {
  const openTabs = useKine((s) => s.ui.openTabs);
  const [names, setNames] = useState<Record<string, string>>({});
  const key = openTabs.join(',');
  useEffect(() => {
    if (key === '') return;
    getKine()
      .query('projects.list', {})
      .then((r) => setNames(Object.fromEntries(r.projects.map((p) => [p.id, p.name]))))
      .catch(() => undefined);
  }, [key]);
  return { openTabs, names };
}

export function TitleBar({ cellWidth, tabs: destTabs, activeId: destActiveId, onSelect: onSelectDest, onClose: onCloseDest, panels }: TitleBarProps) {
  const { openTabs, names } = useFilmTabs();
  const tabs: TabSpec[] = [
    ...destTabs.filter((t) => t.kind !== 'project'),
    ...openTabs.map((id) => ({ id, label: names[id] ?? 'Film', kind: 'project' as const })),
  ];
  const activeId = destActiveId;
  const film = (id: string): boolean => openTabs.includes(id);
  const swallow = (): void => undefined;
  const onSelect = (id: string): void => (film(id) ? void switchTab(getKine(), id).catch(swallow) : onSelectDest(id));
  const onClose = (id: string): void => (film(id) ? void closeTab(getKine(), id).catch(swallow) : onCloseDest(id));
  return (
    <div
      data-drag-region=""
      data-shell="titlebar"
      style={{ height: 'var(--layout-titlebar)', flex: 'none', display: 'flex', background: 'var(--surface-sidebar)', borderBottom: '1px solid var(--border)' }}
    >
      <div
        style={{ width: cellWidth, flex: 'none', display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px', boxSizing: 'border-box', borderRight: '1px solid var(--border)' }}
      >
        {/* The OS draws the traffic lights here (titleBarStyle hiddenInset); these keep their reference footprint. */}
        <span aria-hidden="true" style={{ width: 12, height: 12 }} />
        <span aria-hidden="true" style={{ width: 12, height: 12 }} />
        <span aria-hidden="true" style={{ width: 12, height: 12 }} />
        <span
          // kine-allow: ref home-a-history.html (600 14px/20px has no exact type class)
          style={{ marginLeft: 10, display: 'flex', alignItems: 'center', gap: 8, font: '600 14px/20px var(--font-sans)' }}
        >
          <img src={mark} alt="" width={18} height={18} style={{ flex: 'none' }} />
          Kine
        </span>
      </div>
      {panels ? (
        <button
          type="button"
          className={panels.outlineShown ? 'k-iconbtn k-iconbtn--active' : 'k-iconbtn'}
          style={{ alignSelf: 'center', margin: '0 var(--space-1)' }}
          aria-label={panels.outlineShown ? 'Hide outline' : 'Show outline'}
          aria-pressed={panels.outlineShown}
          onClick={panels.onToggleOutline}
        >
          <Icon name="panelleft" size={16} />
        </button>
      ) : null}
      <div style={{ display: 'flex', flex: 1, minWidth: 0 }} role="tablist">
        {tabs.map((t) => {
          const active = t.id === activeId;
          return (
            <div
              key={t.id}
              className={active ? 'k-tab k-tab--active' : 'k-tab'}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              onClick={() => onSelect(t.id)}
              onKeyDown={(e) => activate(e, () => onSelect(t.id))}
            >
              <Icon name={TAB_ICON[t.kind]} size={14} />
              <span className="k-tab__label">{t.label}</span>
              {t.kind === 'project' ? (
                <Icon
                  name="x"
                  size={13}
                  role="button"
                  tabIndex={0}
                  aria-label={`Close ${t.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose(t.id);
                  }}
                  onKeyDown={(e) => activate(e, () => onClose(t.id))}
                />
              ) : null}
            </div>
          );
        })}
      </div>
      {panels?.rightVisible ? (
        <button
          type="button"
          className={panels.rightShown ? 'k-iconbtn k-iconbtn--active' : 'k-iconbtn'}
          style={{ alignSelf: 'center', margin: '0 var(--space-1)' }}
          aria-label={panels.rightShown ? 'Hide panel' : 'Show panel'}
          aria-pressed={panels.rightShown}
          onClick={panels.onToggleRight}
        >
          <Icon name="panelright" size={16} />
        </button>
      ) : null}
    </div>
  );
}
