// Project screen (Q-1-37, 13 §3): the root canvas of the open project.
import { Suspense, lazy, useEffect, useState } from 'react';
import type { KineClient } from '@kine/schema/client';
import { getKine } from '../kine';
import { closeOverlay, closeProject, useKine } from '../store';
import { useProjectStream } from '../store/project-stream';
import { AppShell } from '../shell/AppShell';
import { Icon } from '../shell/icons';
import { liveStatusItems } from '../shell/live-status';
import { Badge, Button, EmptyState } from '../ui';
import { RootCanvas } from './RootCanvas';
import { SceneCanvas } from './SceneCanvas';
import styles from './ProjectScreen.module.css';

// The detail overlay is lazy-loaded (13 §8); the shot card opens it through the store (Q-1-119).
const Overlay = lazy(() => import('../overlay/Overlay'));

/** Leaves the project: the engine closes it first; on failure the screen stays and the error is returned. */
export async function leaveProject(client: Pick<KineClient, 'command'>, projectId: string, goHome: () => void): Promise<Error | null> {
  try {
    await client.command('project.close', { id: projectId });
  } catch (err) {
    return err instanceof Error ? err : new Error(String(err));
  }
  goHome();
  return null;
}

export default function ProjectScreen() {
  const projectId = useKine((s) => s.ui.projectId);
  const sceneId = useKine((s) => s.ui.sceneId);
  const overlayTakeId = useKine((s) => s.ui.overlayTakeId);
  const name = useKine((s) => (projectId === null ? undefined : (s.entities['project']?.[projectId] as { name?: string } | undefined)?.name));
  const { error, retry } = useProjectStream(projectId);
  const [closeError, setCloseError] = useState<string | null>(null);
  const llm = useKine((s) => s.app.llm);
  const providers = useKine((s) => s.app.providers);

  // Esc closes the overlay (13 §6).
  useEffect(() => {
    if (overlayTakeId === null) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') closeOverlay();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [overlayTakeId]);

  const goHome = (): void => {
    if (projectId === null) return closeProject();
    void leaveProject(getKine(), projectId, closeProject).then((err) => setCloseError(err ? err.message : null));
  };

  let body;
  if (projectId === null) {
    body = <EmptyState icon={<Icon name="home" size={16} />} title="No project open" />;
  } else if (error !== null) {
    body = (
      <div className={styles['problem']} role="alert">
        <EmptyState icon={<Icon name="alert" size={16} />} title="Couldn't load the project" subtitle={error.message} />
        <Button onClick={retry}>Retry</Button>
      </div>
    );
  } else {
    body = sceneId === null ? <RootCanvas projectId={projectId} /> : <SceneCanvas projectId={projectId} sceneId={sceneId} />;
  }

  return (
    <>
      <AppShell
        titleBar={{
          cellWidth: 240,
          tabs: [
            { id: 'home', label: 'Home', kind: 'home' },
            ...(projectId === null ? [] : [{ id: projectId, label: name ?? '', kind: 'project' as const }]),
          ],
          activeId: projectId ?? 'home',
          // One project is open at a time (Q-1-89): the Home tab and the project tab's close both leave the project.
          onSelect: (id) => id === 'home' && goHome(),
          onClose: goHome,
        }}
        status={{ items: liveStatusItems({ llm, providers }), right: [] }}
      >
        {/* The content area is a column: an alert row when present, then the canvas filling the rest. */}
        <div className={styles['content']}>
          {closeError !== null ? (
            <div className={styles['alert']} role="alert">
              <Badge tone="danger">{`Couldn't close the project: ${closeError}`}</Badge>
            </div>
          ) : null}
          <div className={styles['body']}>{body}</div>
        </div>
      </AppShell>
      {projectId !== null && overlayTakeId !== null ? (
        <Suspense fallback={null}>
          <Overlay key={overlayTakeId} projectId={projectId} takeId={overlayTakeId} onClose={closeOverlay} />
        </Suspense>
      ) : null}
    </>
  );
}
