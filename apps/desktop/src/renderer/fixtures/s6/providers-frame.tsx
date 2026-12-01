// The window around the Providers static screens (providers-list.html, providers-empty.html): three tabs, the reference sidebar and status bar.
import type { ReactNode } from 'react';
import { AppShell } from '../../shell/AppShell';
import type { BannerSpec } from '../../shell/Banner';
import { Sidebar } from '../../shell/Sidebar';
import type { StatusBarProps } from '../../shell/StatusBar';
import type { TabSpec } from '../../shell/TitleBar';
import { REF_PROJECTS } from '../shell-data';

const TABS: TabSpec[] = [
  { id: 'providers', label: 'Providers', kind: 'providers' },
  { id: 'card-film', label: 'Card Film', kind: 'project' },
  { id: 'last-ferry', label: 'The Last Ferry', kind: 'project' },
];
export const PROVIDERS_STATUS: StatusBarProps = {
  items: [
    { label: 'Claude Code', tone: 'success' },
    { label: 'BytePlus', tone: 'success' },
    { label: 'Kling: paused', tone: 'warning' },
  ],
  right: ['412 GB free', '2 generations running'],
};

export function ProvidersFrame({ banner, aside, children }: { banner?: BannerSpec; aside?: ReactNode; children: ReactNode }) {
  const noop = (): void => undefined;
  return (
    <AppShell
      titleBar={{ cellWidth: 280, tabs: TABS, activeId: 'providers', onSelect: noop, onClose: noop }}
      banners={[banner]}
      left={<Sidebar active="providers" projects={REF_PROJECTS} onOpenProject={noop} onNewProject={noop} onImportProject={noop} />}
      status={PROVIDERS_STATUS}
    >
      <div style={{ display: 'flex', height: '100%' }}>
        <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>{children}</div>
        {aside}
      </div>
    </AppShell>
  );
}
