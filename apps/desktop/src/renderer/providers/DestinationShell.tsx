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
import { NewFilmDialog, type NewFilmValues } from '../home/NewFilmDialog';
import { usableModels } from '../settings/SettingsScreen';

const LABEL: Record<Exclude<Destination, 'home'>, string> = { providers: 'Providers', skills: 'Skills', settings: 'Settings' };

export function DestinationShell({ destination, banners, aside, children }: { destination: Exclude<Destination, 'home'>; banners?: readonly (BannerSpec | null)[]; aside?: ReactNode; children: ReactNode }) {
  const [projects, setProjects] = useState<ProjectRegistryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const status = useStatusBar();
  const [creating, setCreating] = useState(false);
  const [videoModels, setVideoModels] = useState<Array<{ id: string; name: string }>>([]);
  useEffect(() => {
    if (!creating) return;
    void getKine()
      .query('catalog.models', {})
      .then((c) => setVideoModels(usableModels(c, 'video')))
      .catch(() => setVideoModels([]));
  }, [creating]);
  const refresh = useCallback(async (): Promise<void> => {
    try {
      setProjects((await getKine().query('projects.list', {})).projects);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  // Same row actions as Home: rename and move to trash, then reload the list.
  const rename = async (id: string, name: string): Promise<void> => {
    setError(null);
    try {
      await getKine().command('project.rename', { id, name });
      await refresh();
    } catch (err) {
      setError(messageOf(err));
    }
  };
  const trash = async (id: string): Promise<void> => {
    setError(null);
    try {
      await getKine().command('project.trash', { id });
      await refresh();
    } catch (err) {
      setError(messageOf(err));
    }
  };
  const open = useCallback(async (id: string): Promise<void> => {
    try {
      await getKine().command('project.open', { id });
      openProject(id);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  const create = async ({ name, brief, defaultVideoModel }: NewFilmValues): Promise<void> => {
    setCreating(false);
    setError(null);
    try {
      const made = await getKine().command('project.create', { name, brief, ...(defaultVideoModel !== undefined ? { defaultVideoModel } : {}) });
      await open(made.id);
    } catch (err) {
      setError(messageOf(err));
    }
  };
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
          onNewProject={() => setCreating(true)}
          onRenameProject={(id, name) => void rename(id, name)}
          onTrashProject={(id) => void trash(id)}
        />
      }
      status={status}
    >
      <div style={{ display: 'flex', height: '100%' }}>
        <div data-screen={destination} style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: 'var(--space-10) var(--space-12)', boxSizing: 'border-box' }}>
          {creating ? <NewFilmDialog videoModels={videoModels} onCreate={(v) => void create(v)} onClose={() => setCreating(false)} /> : null}
          {error !== null ? <div role="alert" className="body" style={{ color: 'var(--danger)', marginBottom: 'var(--space-3)' }}>{error}</div> : null}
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
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 'var(--space-4)', marginBottom: 'var(--space-6)' }}>
      <div>
        <div className="title-lg">{title}</div>
        <div className="body" style={{ color: 'var(--text-muted)', marginTop: 'var(--space-1)', maxWidth: 560 }}>
          {text}
        </div>
      </div>
      <span style={{ flex: 1 }} />
      {action}
    </div>
  );
}
