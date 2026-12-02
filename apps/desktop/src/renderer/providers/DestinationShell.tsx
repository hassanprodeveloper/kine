// The app shell of a sidebar destination page (Providers, Skills): one non-closable tab labelled with the destination (G6, rule 7),
// the sidebar with that destination active, the banner slot and the status bar.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { ProjectRegistryEntry } from '@kine/schema';
import { getKine } from '../kine';
import { AppShell } from '../shell/AppShell';
import type { BannerSpec } from '../shell/Banner';
import { useStatusBar } from '../shell/live-status';
import { projectMeta, Sidebar, type Destination } from '../shell/Sidebar';
import { messageOf } from '../home/ProjectList';
import { openDestination, openProject } from '../store';

const LABEL: Record<Exclude<Destination, 'home'>, string> = { providers: 'Providers', skills: 'Skills', settings: 'Settings' };

export function DestinationShell({ destination, banners, aside, children }: { destination: Exclude<Destination, 'home'>; banners?: readonly (BannerSpec | null)[]; aside?: ReactNode; children: ReactNode }) {
  const [projects, setProjects] = useState<ProjectRegistryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const status = useStatusBar();
  useEffect(() => {
    let alive = true;
    getKine()
      .query('projects.list', {})
      .then((r) => alive && setProjects(r.projects))
      .catch((err) => alive && setError(messageOf(err)));
    return () => {
      alive = false;
    };
  }, []);
  const open = useCallback(async (id: string): Promise<void> => {
    try {
      await getKine().command('project.open', { id });
      openProject(id);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  return (
    <AppShell
      titleBar={{ cellWidth: 280, tabs: [{ id: destination, label: LABEL[destination], kind: destination }], activeId: destination, onSelect: () => undefined, onClose: () => undefined }}
      banners={banners ?? []}
      left={
        <Sidebar
          active={destination}
          projects={projects.map((p) => ({ id: p.id, name: p.name, meta: projectMeta(p.progress) }))}
          onDestination={(d) => openDestination(d)}
          onOpenProject={(id) => void open(id)}
        />
      }
      status={status}
    >
      <div style={{ display: 'flex', height: '100%' }}>
        <div data-screen={destination} style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: '40px 48px', boxSizing: 'border-box' }}>
          {error !== null ? <div role="alert" className="body" style={{ color: 'var(--danger)', marginBottom: 12 }}>{error}</div> : null}
          {children}
        </div>
        {aside}
      </div>
    </AppShell>
  );
}

/** The page heading (providers-list.html): title, one line of help and the action slot at the right. */
export function PageHead({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, marginBottom: 24 }}>
      <div>
        <div className="title-lg">{title}</div>
        <div className="body" style={{ color: 'var(--text-muted)', marginTop: 4, maxWidth: 560 }}>
          {text}
        </div>
      </div>
      <span style={{ flex: 1 }} />
      {action}
    </div>
  );
}
