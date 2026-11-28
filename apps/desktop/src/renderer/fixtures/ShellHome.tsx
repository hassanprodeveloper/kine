// Fixture `shell-home`: the Home-tab shell of reference/home-a-empty.html with an empty content area.
import { useState } from 'react';
import { AppShell } from '../shell/AppShell';
import type { BannerSpec } from '../shell/Banner';
import { Sidebar } from '../shell/Sidebar';
import { REF_PROJECTS, REF_STATUS, REF_TABS } from './shell-data';

export default function ShellHome() {
  const [active, setActive] = useState('home');
  const [tabs, setTabs] = useState(REF_TABS);
  const params = new URLSearchParams(window.location.search);
  // `&banners=offline,back-online`: G4 test input; copy from Banner.md / docs/README.md.
  const BANNERS: Record<string, BannerSpec> = {
    offline: { id: 'offline', priority: 2, tone: 'warning', icon: 'wifioff', text: "You're offline. Generations will resume when you're back online." },
    'back-online': { id: 'back-online', priority: 5, tone: 'success', icon: 'check', text: 'Back online, syncing 3 jobs' },
  };
  const banners = (params.get('banners') ?? '').split(',').map((b) => BANNERS[b]);
  return (
    <AppShell
      titleBar={{
        cellWidth: 280,
        tabs,
        activeId: active,
        onSelect: setActive,
        onClose: (id) => {
          setTabs((t) => t.filter((x) => x.id !== id));
          if (id === active) setActive('home');
        },
      }}
      banners={banners}
      left={<Sidebar active="home" projects={REF_PROJECTS} onOpenProject={setActive} onNewProject={() => undefined} onImportProject={() => undefined} />}
      status={REF_STATUS}
    />
  );
}
