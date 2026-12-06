// Title bar (app-shell.md, TitleTab.md; markup from reference/home-a-history.html and canvas-app-view.html).
import { useEffect, useState, type CSSProperties } from 'react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { closeTab, switchTab } from '../store/tabs';
import mark from '../assets/brand/kine-icon.svg';
import { IconButton, Tab, TabList, Tabs, ToggleButton } from '../ui/kit';
import { Icon, ICONS, type IconKey } from './icons';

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

// Selected panel toggle: the tab strip's one selected treatment (accent, no solid fill); the kit's :where([data-selected]) fill is overridden through its custom properties.
const QUIET_ON = { '--button-face': 'transparent', '--button-edge': 'transparent', '--button-text': 'var(--brand-text)' } as CSSProperties;
const QUIET_OFF = { '--button-text': 'var(--text-muted)' } as CSSProperties;

const TAB_ICON: Record<TabSpec['kind'], IconKey> = { home: 'home', project: 'film', providers: 'key', skills: 'skills', settings: 'settings' };

/** The no-tabs bar of the setup (setup-a1-welcome.html): window controls and the Kine mark, one cell, no sidebar divider. */
export function PlainTitleBar() {
  return (
    <div
      data-drag-region=""
      data-shell="titlebar"
      style={{ height: 'var(--layout-titlebar)', flex: 'none', display: 'flex', alignItems: 'center', gap: 'var(--spacing-2)', padding: '0 var(--spacing-3)', background: 'var(--surface-sidebar)',
        borderBottom: '1px solid var(--border)' }}
    >
      <span aria-hidden="true" style={{ width: 12, height: 12 }} />
      <span aria-hidden="true" style={{ width: 12, height: 12 }} />
      <span aria-hidden="true" style={{ width: 12, height: 12 }} />
      <span
        // kine-allow: ref setup-a1-welcome.html (600 14px/20px has no exact type class)
        style={{ marginLeft: 'var(--spacing-2)', display: 'flex', alignItems: 'center', gap: 'var(--spacing-2)',
          font: '600 14px/20px var(--font-sans)' }}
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
    ...openTabs.map((id) => ({ id, label: names[id] ?? destTabs.find((t) => t.id === id)?.label ?? 'Film', kind: 'project' as const })),
    // A-U1-T01-2: a project tab the screen passes that the store has not opened (fixtures) still shows.
    ...destTabs.filter((t) => t.kind === 'project' && !openTabs.includes(t.id)),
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
        style={{ width: cellWidth, flex: 'none', display: 'flex', alignItems: 'center', gap: 'var(--spacing-2)', padding: '0 var(--spacing-3)', boxSizing: 'border-box',
          borderRight: '1px solid var(--border)' }}
      >
        {/* The OS draws the traffic lights here (titleBarStyle hiddenInset); these keep their reference footprint. */}
        <span aria-hidden="true" style={{ width: 12, height: 12 }} />
        <span aria-hidden="true" style={{ width: 12, height: 12 }} />
        <span aria-hidden="true" style={{ width: 12, height: 12 }} />
        <span
          // kine-allow: ref home-a-history.html (600 14px/20px has no exact type class)
          style={{ marginLeft: 'var(--spacing-2)', display: 'flex', alignItems: 'center', gap: 'var(--spacing-2)',
            font: '600 14px/20px var(--font-sans)' }}
        >
          <img src={mark} alt="" width={18} height={18} style={{ flex: 'none' }} />
          Kine
        </span>
      </div>
      {panels ? (
        <ToggleButton
          variant="quiet"
          style={({ isSelected }) => ({ alignSelf: 'center', margin: '0 var(--space-1)', ...(isSelected ? QUIET_ON : QUIET_OFF) })}
          aria-label={panels.outlineShown ? 'Hide outline' : 'Show outline'}
          isSelected={panels.outlineShown}
          onChange={panels.onToggleOutline}
        >
          <Icon name="panelleft" size={16} />
        </ToggleButton>
      ) : null}
      <Tabs selectedKey={activeId} onSelectionChange={(k) => onSelect(String(k))} style={{ flex: 1, minWidth: 0 }}>
        {/* A-U4-T02-2: a lone tab (no close button) was 37 px tall against 44 px for a closable one, so its underline sat above the bar's bottom edge; every strip is now at least the title bar's height. */}
        <TabList aria-label="Open tabs" items={tabs} style={{ border: 0, minHeight: 'var(--layout-titlebar)' }}>
          {(t) => (
            <Tab key={t.id} id={t.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
              <Icon name={TAB_ICON[t.kind]} size={14} />
              <span>{t.label}</span>
              {t.kind === 'project' ? <IconButton variant="quiet" size="sm" style={{ color: 'var(--text-muted)', marginInlineEnd: 'calc(var(--space-1) * -1)' }} icon={ICONS.x} aria-label={`Close ${t.label}`} onPress={() => onClose(t.id)} /> : null}
            </Tab>
          )}
        </TabList>
      </Tabs>
      {panels?.rightVisible ? (
        <ToggleButton
          variant="quiet"
          style={({ isSelected }) => ({ alignSelf: 'center', margin: '0 var(--space-1)', ...(isSelected ? QUIET_ON : QUIET_OFF) })}
          aria-label={panels.rightShown ? 'Hide panel' : 'Show panel'}
          isSelected={panels.rightShown}
          onChange={panels.onToggleRight}
        >
          <Icon name="panelright" size={16} />
        </ToggleButton>
      ) : null}
    </div>
  );
}
