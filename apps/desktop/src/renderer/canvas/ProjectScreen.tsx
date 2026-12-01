// Project screen (Q-1-37, 13 §3): the root canvas of the open project, laid out as reference/canvas-app-view.html:
// title bar with the project tab and Share, the 240 px Outline aside, the canvas, the right slot (inspector or the
// 420 px scene panel), the status bar. Outline and inspector content come later (PLAN S4); their frames are drawn here.
import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import type { KineClient } from '@kine/schema/client';
import { getKine } from '../kine';
import { closeOverlay, closeProject, useKine, type RightPanel } from '../store';
import { useProjectStream } from '../store/project-stream';
import { AppShell } from '../shell/AppShell';
import { Icon } from '../shell/icons';
import { liveStatusItems } from '../shell/live-status';
import { Badge, Button, EmptyState } from '../ui';
import { ScenePanelLive } from '../scenes/ScenePanelLive';
import { InspectorLive } from './InspectorLive';
import { OutlineLive } from './OutlineLive';
import { RootCanvas } from './RootCanvas';

// The detail overlay is lazy-loaded (13 §8); a shot's video card opens it through the store (Q-1-119).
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

/**
 * A k-seg as the reference draws it; the first item is on. The Outline/Assets and Canvas/List switches have no
 * specified behavior (U26): they render as drawn and do nothing.
 */
function Seg({ items, stretch = false }: { items: readonly [string, string]; stretch?: boolean }) {
  return (
    <div className="k-seg" role="group" style={stretch ? { display: 'flex' } : undefined}>
      {items.map((label, i) => (
        <button
          key={label}
          type="button"
          className={i === 0 ? 'k-seg__item k-seg__item--on' : 'k-seg__item'}
          aria-pressed={i === 0}
          style={stretch ? { flex: 1 } : undefined}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** The 240 px Outline aside (canvas-app-view.html); `tree` is the live outline (C8), absent in the layout tests. */
export function OutlineAside({ tree = false }: { tree?: boolean }) {
  return (
    <aside
      aria-label="Outline"
      style={{
        width: 240, flex: 'none', background: 'var(--surface-sidebar)', borderRight: '1px solid var(--border)', display: 'flex',
        flexDirection: 'column', padding: 12, gap: 10, boxSizing: 'border-box',
      }}
    >
      <Seg items={['Outline', 'Assets']} stretch />
      <div className="k-overline" style={{ padding: '4px 8px 0' }}>
        Pipeline
      </div>
      {tree ? <OutlineLive /> : null}
    </aside>
  );
}

/** The right slot: the inspector frame (`k-inspector`, 320 px) or the scene panel frame (`k-detail`, 420 px). Instant (M8). */
export function RightSlot({ panel }: { panel: RightPanel }) {
  const selection = useKine((s) => s.ui.selection);
  if (panel === 'inspector') {
    return selection?.kind === 'card' ? <InspectorLive cardId={selection.id} /> : <aside className="k-inspector" style={{ flex: 'none' }} aria-label="Inspector" />;
  }
  if (panel === 'scene') return <ScenePanelLive />;
  return null;
}

/** The content row: the canvas area with the Canvas/List switch over it, then the right slot. */
export function ProjectLayout({ panel, children }: { panel: RightPanel; children?: ReactNode }) {
  return (
    <div style={{ height: '100%', display: 'flex' }}>
      <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
        {children}
        <div
          style={{ position: 'absolute', left: 16, top: 16, padding: 3, background: 'var(--surface-card)', border: '1px solid var(--border-strong)', borderRadius: 11 }} // kine-allow: ref canvas-app-view.html (11px radius, no exact token)
        >
          <Seg items={['Canvas', 'List']} />
        </div>
      </div>
      <RightSlot panel={panel} />
    </div>
  );
}

export default function ProjectScreen() {
  const projectId = useKine((s) => s.ui.projectId);
  const overlayTakeId = useKine((s) => s.ui.overlayTakeId);
  const name = useKine((s) => (projectId === null ? undefined : (s.entities['project']?.[projectId] as { name?: string } | undefined)?.name));
  const { error, retry } = useProjectStream(projectId);
  const [closeError, setCloseError] = useState<string | null>(null);
  const llm = useKine((s) => s.app.llm);
  const providers = useKine((s) => s.app.providers);
  const rightPanel = useKine((s) => s.ui.rightPanel);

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
      <div
        role="alert"
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-3)', padding: 'var(--space-5)' }}
      >
        <EmptyState icon={<Icon name="alert" size={16} />} title="Couldn't load the project" subtitle={error.message} />
        <Button onClick={retry}>Retry</Button>
      </div>
    );
  } else {
    body = <RootCanvas projectId={projectId} />;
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
          // Share has no specified behavior (U26): drawn, does nothing.
          right: (
            <button type="button" className="k-btn k-btn--secondary k-btn--sm">
              Share
            </button>
          ),
        }}
        left={projectId === null ? undefined : <OutlineAside tree />}
        status={{ items: liveStatusItems({ llm, providers }), right: [] }}
      >
        {/* The content area is a column: an alert row when present, then the canvas and right slot filling the rest. */}
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
          {closeError !== null ? (
            <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', padding: 'var(--space-2) var(--space-4)' }}>
              <Badge tone="danger">{`Couldn't close the project: ${closeError}`}</Badge>
            </div>
          ) : null}
          <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
            {projectId === null ? body : <ProjectLayout panel={rightPanel}>{body}</ProjectLayout>}
          </div>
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
