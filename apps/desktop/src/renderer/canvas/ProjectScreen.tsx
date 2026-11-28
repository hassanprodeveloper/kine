// Project screen (Q-1-37, 13 §3): the root canvas of the open project.
import { Suspense, lazy, useEffect, useState } from 'react';
import type { KineClient } from '@kine/schema/client';
import { Home, TriangleAlert } from 'lucide-react';
import { getKine } from '../kine';
import { closeOverlay, closeProject, useKine } from '../store';
import { useProjectStream } from '../store/project-stream';
import { AppFrame, Badge, Button, EmptyState, NavRow } from '../ui';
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
    body = <EmptyState icon={<Home size={16} strokeWidth={1.5} />} title="No project open" />;
  } else if (error !== null) {
    body = (
      <div className={styles['problem']} role="alert">
        <EmptyState icon={<TriangleAlert size={16} strokeWidth={1.5} />} title="Couldn't load the project" subtitle={error.message} />
        <Button onClick={retry}>Retry</Button>
      </div>
    );
  } else {
    body = sceneId === null ? <RootCanvas projectId={projectId} /> : <SceneCanvas projectId={projectId} sceneId={sceneId} />;
  }

  return (
    <>
      <AppFrame
        sidebar={
          <NavRow icon={<Home size={16} strokeWidth={1.5} />} onClick={goHome}>
            Home
          </NavRow>
        }
        topBar={name ?? ''}
        // The status bar's signals (connectivity, CLI, jobs) are wired in a later slice; nothing is shown until then.
      >
        {closeError !== null ? (
          <div className={styles['alert']} role="alert">
            <Badge tone="danger">{`Couldn't close the project: ${closeError}`}</Badge>
          </div>
        ) : null}
        {body}
      </AppFrame>
      {projectId !== null && overlayTakeId !== null ? (
        <Suspense fallback={null}>
          <Overlay key={overlayTakeId} projectId={projectId} takeId={overlayTakeId} onClose={closeOverlay} />
        </Suspense>
      ) : null}
    </>
  );
}
