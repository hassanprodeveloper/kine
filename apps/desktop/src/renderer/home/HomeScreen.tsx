import { useCallback, useEffect, useState } from 'react';
import type { ProjectRegistryEntry } from '@kine/schema';
import { getKine } from '../kine';
import { openDestination, openProject } from '../store';
import { AppShell } from '../shell/AppShell';
import { useAppBanners, useStatusBar } from '../shell/live-status';
import { projectMeta, Sidebar } from '../shell/Sidebar';
import { usableModels } from '../settings/SettingsScreen';
import { Button, Panel } from '../ui';
import styles from './HomeScreen.module.css';
import { isTakeOverQuestion, messageOf } from './ProjectList';
import { NewFilmDialog, type DialogProfile, type NewFilmValues } from './NewFilmDialog';
import ReportIssue from '../overlay/ReportIssue';
import { HomeA } from './studio/HomeA';
import { useStudioComposer, useStudioHistory } from './studio/useStudio';

const HOME_TABS = [{ id: 'home', label: 'Home', kind: 'home' }] as const;

/** The `project.create` payload: the video type and touched preferences go only once the profiles loaded (custom rows are sent later). */
/** The picker, then the copy; a cancelled pick sends nothing. Returns the delivered folder or null. */
export async function exportFilmFolder(client: Pick<ReturnType<typeof getKine>, 'command'>, projectId: string): Promise<string | null> {
  const { path } = await client.command('export.chooseDestination', {});
  if (path === null) return null;
  return (await client.command('project.exportFolder', { projectId, destination: path })).path;
}

export function createPayload({ name, brief, defaultVideoModel, videoType, preferences }: NewFilmValues, withProfiles: boolean) {
  return { name, brief, ...(defaultVideoModel !== undefined ? { defaultVideoModel } : {}), ...(withProfiles ? { videoType, preferences } : {}) };
}

export default function HomeScreen() {
  const [projects, setProjects] = useState<ProjectRegistryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [takeOver, setTakeOver] = useState<{ id: string; question: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const status = useStatusBar();
  const banners = useAppBanners({ setup: true });
  const [videoModels, setVideoModels] = useState<Array<{ id: string; name: string }>>([]);
  const [profiles, setProfiles] = useState<DialogProfile[]>([]);
  const history = useStudioHistory();
  const [reportTakeId, setReportTakeId] = useState<string | null>(null);
  const composer = useStudioComposer({ onSent: history.reload, onError: setError, onPending: history.addPending });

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

  useEffect(() => {
    if (!creating) return;
    void getKine()
      .query('catalog.models', {})
      .then((c) => setVideoModels(usableModels(c, 'video')))
      .catch(() => setVideoModels([]));
    void getKine()
      .query('director.profiles', {})
      .then((r) => setProfiles(r.profiles))
      .catch(() => setProfiles([]));
  }, [creating]);

  const open = useCallback(async (id: string, confirmed = false): Promise<void> => {
    setError(null);
    setTakeOver(null);
    try {
      await getKine().command('project.open', confirmed ? { id, takeOver: true } : { id });
      openProject(id);
    } catch (err) {
      if (isTakeOverQuestion(err)) setTakeOver({ id, question: messageOf(err) });
      else setError(messageOf(err));
    }
  }, []);

  const create = async ({ name, brief, defaultVideoModel, videoType, preferences, custom }: NewFilmValues): Promise<void> => {
    setCreating(false);
    setError(null);
    try {
      const made = await getKine().command('project.create', createPayload({ name, brief, defaultVideoModel, videoType, preferences, custom }, profiles.length > 0));
      await refresh();
      // project.create leaves the film closed; opening is a separate, explicit step (Q-1-77).
      await open(made.id);
      // Custom fields are not part of project.create; they are saved once the film is open (A-19).
      if (custom.length > 0) await getKine().command('project.setPreferences', { custom }, `project:${made.id}`);
    } catch (err) {
      setError(messageOf(err));
    }
  };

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

  // Export film folder… (DL-101 (4)): the same picker as export, then the copy; a cancelled pick does nothing.
  const exportFolder = async (id: string): Promise<void> => {
    setError(null);
    try {
      await exportFilmFolder(getKine(), id);
    } catch (err) {
      setError(messageOf(err));
    }
  };

  // Import film (DL-96): the engine asks for the folder; a cancelled pick does nothing, a refused folder shows its reason.
  const importFilm = async (): Promise<void> => {
    setError(null);
    try {
      const r = await getKine().command('project.import', {});
      if (r.projectId !== null) await refresh();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  // Locate… (DL-96): the engine asks for the folder the film moved to, then links it.
  const locate = async (projectId: string): Promise<void> => {
    setError(null);
    try {
      const r = await getKine().command('project.locate', { projectId });
      if (r.ok) await refresh();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  // Resume (C-05): one `project.resume`, then the list shows the film running.
  const resume = async (projectId: string): Promise<void> => {
    setError(null);
    try {
      await getKine().command('project.resume', { projectId });
      await refresh();
    } catch (err) {
      setError(messageOf(err));
    }
  };

  const list = projects ?? [];

  return (
    <AppShell
      banners={banners}
      titleBar={{ cellWidth: 280, tabs: HOME_TABS, activeId: 'home', onSelect: () => undefined, onClose: () => undefined }}
      left={
        <Sidebar
          active="home"
          onDestination={(d) => openDestination(d)}
          projects={list.map((p) => ({ id: p.id, name: p.name, meta: projectMeta(p.progress), missing: p.missing, pausedReason: p.pausedReason }))}
          onOpenProject={(id) => void open(id)}
          onNewProject={() => setCreating(true)}
          onImportProject={() => void importFilm()}
          onRenameProject={(id, name) => void rename(id, name)}
          onTrashProject={(id) => void trash(id)}
          onExportFolder={(id) => void exportFolder(id)}
          onLocateProject={(id) => void locate(id)}
          onResumeProject={(id) => void resume(id)}
        />
      }
      status={status}
    >
      <div className={styles['page']} data-screen="home">
        {creating ? <NewFilmDialog videoModels={videoModels} profiles={profiles} onCreate={(v) => void create(v)} onClose={() => setCreating(false)} /> : null}
        {error !== null ? (
          <Panel role="alert" className={styles['error']}>
            <span>{error}</span>
            <Button variant="ghost" onClick={() => setError(null)}>
              Dismiss
            </Button>
          </Panel>
        ) : null}
        {takeOver !== null ? (
          <Panel role="alert" className={styles['error']}>
            <span>{takeOver.question}</span>
            <Button variant="primary" onClick={() => void open(takeOver.id, true)}>
              Open anyway
            </Button>
          </Panel>
        ) : null}
        <HomeA
          composer={composer}
          history={history.items}
          filter={history.filter}
          onFilter={history.setFilter}
          countOf={() => history.total}
          onToggleFavorite={history.toggleFavorite}
          onRetry={history.retry}
          busyIds={history.busy}
          historyError={history.error}
          onReloadHistory={() => void history.reload()}
          onReport={setReportTakeId}
          reportPanel={
            reportTakeId === null ? null : (
              <ReportIssue
                key={reportTakeId}
                takeId={reportTakeId}
                pin={null}
                onClearPin={() => undefined}
                canPinTime={false}
                onPinTime={() => undefined}
                onClose={() => setReportTakeId(null)}
              />
            )
          }
          onNewProject={() => setCreating(true)}
        />
      </div>
    </AppShell>
  );
}
