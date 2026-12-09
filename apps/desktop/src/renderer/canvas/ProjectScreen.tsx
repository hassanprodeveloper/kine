// Project screen (Q-1-37, 13 §3): the root canvas of the open project, laid out as reference/canvas-app-view.html:
// title bar with the project tab, the 240 px Outline aside, the canvas, the right slot (inspector or the
// 420 px scene panel), the status bar. Outline and inspector content come later (PLAN S4); their frames are drawn here.
import styles from './ProjectLayout.module.css';
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import type { KineClient } from '@kine/schema/client';
import { getKine } from '../kine';
import { closeOverlay, closeProject, select, setPanelCollapsed, setView, useKine, type RightPanel } from '../store';
import { useProjectStream } from '../store/project-stream';
import { AppShell } from '../shell/AppShell';
import { Icon } from '../shell/icons';
import { useAppBanners, useStatusBar } from '../shell/live-status';
import { Badge, EmptyState } from '../ui';
import { Button, ToggleButton, ToggleButtonGroup } from '../ui/kit';
import { ScenePanelLive } from '../scenes/ScenePanelLive';
import { ElementPanelLive } from '../sheets/ElementPanelLive';
import { closeScriptPanelFocusOpen, ScriptPanelLive } from '../nodes/script/ScriptPanel';
import { InspectorLive, InspectorShotsNode } from './InspectorLive';
import { OutlineLive } from './OutlineLive';
import { RootCanvas } from './RootCanvas';
import { ProjectList } from '../list/ProjectList';
import { dialogOrMenuOpen } from '../app/overlayOpen';

// The detail overlay is lazy-loaded (13 §8); a shot's video card opens it through the store (Q-1-119).
const Overlay = lazy(() => import('../overlay/Overlay'));
// DL-134: the Editor view is lazy-loaded too (13 "Heavy panels").
const EditorScreen = lazy(() => import('../editor/EditorScreen'));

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

/** The 240 px Outline aside (canvas-app-view.html); `tree` is the live outline (C8), absent in the layout tests. */
export function OutlineAside({ tree = false }: { tree?: boolean }) {
  return (
    <aside
      aria-label="Outline"
      className={styles.aside}
      style={{
        width: 240, flex: 'none', background: 'var(--surface-sidebar)', borderRight: '1px solid var(--border)', display: 'flex',
        flexDirection: 'column', padding: 'var(--spacing-3)', gap: 'var(--spacing-3)', boxSizing: 'border-box',
      }}
    >
      <div className="k-overline" style={{ padding: 'var(--spacing-1) var(--spacing-2) 0' }}>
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
    if (selection?.kind === 'node') return <InspectorShotsNode nodeId={selection.id} />;
    return selection?.kind === 'card' ? <InspectorLive cardId={selection.id} /> : <aside className="k-inspector" style={{ flex: 'none' }} aria-label="Inspector" />;
  }
  if (panel === 'scene') return <ScenePanelLive />;
  if (panel === 'element') return <ElementPanelLive />;
  if (panel === 'script') return <ScriptPanelLive />;
  return null;
}

/** The content row: the canvas area with the Canvas/List switch over it, then the right slot. */
export function ProjectLayout({ panel, rightCollapsed = false, children }: { panel: RightPanel; rightCollapsed?: boolean; children?: ReactNode }) {
  return (
    <div className={styles.root}>
      <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
        {children}
      </div>
      {rightCollapsed || panel === null ? null : (
        <div className={styles.right}>
          <RightSlot panel={panel} />
        </div>
      )}
    </div>
  );
}

/** V14-T16 (PL-43): the Canvas/List switch, a kit ToggleButtonGroup floating at the canvas top-left (A-V14-T16-1). */
export function ViewSwitch({ view, onChange }: { view: 'canvas' | 'list' | 'editor'; onChange(v: 'canvas' | 'list' | 'editor'): void }) {
  return (
    <ToggleButtonGroup
      aria-label="View"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[view]}
      onSelectionChange={(keys) => {
        const k = [...keys][0];
        if ((k === 'canvas' || k === 'list' || k === 'editor') && k !== view) onChange(k);
      }}
    >
      <ToggleButton id="canvas" variant="secondary">Canvas</ToggleButton>
      <ToggleButton id="list" variant="secondary">List</ToggleButton>
      <ToggleButton id="editor" variant="secondary">Editor</ToggleButton>
    </ToggleButtonGroup>
  );
}

/** What Esc closes: the detail overlay first, else the Element panel (DL-71) unless a dialog or menu is open and handles its own Esc. */
export function escapeTarget(overlayTakeId: string | null, panel: RightPanel, dialogOpen: boolean): 'overlay' | 'element' | 'script' | null {
  if (overlayTakeId !== null) return 'overlay';
  if (dialogOpen) return null;
  return panel === 'element' ? 'element' : panel === 'script' ? 'script' : null;
}

/** DL-82: the panel a key press toggles (⌘B / Ctrl+B outline, ⌥⌘B / Ctrl+Alt+B right), null for any other key. */
export function panelKey(e: Pick<KeyboardEvent, 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>): 'outline' | 'right' | null {
  if (e.code !== 'KeyB' || e.shiftKey || !(e.metaKey || e.ctrlKey)) return null;
  return e.altKey ? 'right' : 'outline';
}

const isTyping = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export default function ProjectScreen() {
  const projectId = useKine((s) => s.ui.projectId);
  const overlayTakeId = useKine((s) => s.ui.overlayTakeId);
  const name = useKine((s) => (projectId === null ? undefined : (s.entities['project']?.[projectId] as { name?: string } | undefined)?.name));
  const { error, retry } = useProjectStream(projectId);
  const [closeError, setCloseError] = useState<string | null>(null);
  const rightPanel = useKine((s) => s.ui.rightPanel);
  const outlineCollapsed = useKine((s) => s.ui.outlineCollapsed);
  const rightCollapsed = useKine((s) => s.ui.rightPanelCollapsed);
  const view = useKine((s) => s.ui.view);
  const hasSelection = useKine((s) => s.ui.selection !== null);
  const status = useStatusBar();

  // DL-82: collapse or show a panel and store the flag in app settings (instant, M8).
  const toggle = (which: 'outline' | 'right'): void => {
    if (which === 'right' && !hasSelection) return;
    const next = which === 'outline' ? !outlineCollapsed : !rightCollapsed;
    setPanelCollapsed(which, next);
    void getKine().command('settings.update', { patch: which === 'outline' ? { 'ui.outlineCollapsed': next } : { 'ui.rightPanelCollapsed': next } }).catch(() => undefined);
  };
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  useEffect(() => {
    if (projectId === null) return;
    const onKey = (e: KeyboardEvent): void => {
      const which = panelKey(e);
      if (which === null || e.defaultPrevented || isTyping(e.target)) return;
      e.preventDefault();
      toggleRef.current(which);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [projectId]);
  const banners = useAppBanners();

  const overlayOpen = useRef(false);
  overlayOpen.current = overlayTakeId !== null;
  // DUX15: opening a film focuses its first node once. Nodes render after the stream loads and may re-mount while it settles, so a lost focus (back on body) is retried for a short window; a dialog, overlay or focus elsewhere ends it.
  useEffect(() => {
    if (projectId === null) return;
    let raf = 0;
    let frames = 0;
    let focused = false;
    const tryFocus = (): void => {
      const active = document.activeElement;
      const lost = active === null || active === document.body;
      if (!lost && !(focused && active.classList.contains('react-flow__node'))) return;
      if (dialogOrMenuOpen() || overlayOpen.current) return;
      const node = document.querySelector<HTMLElement>('[data-testid="root-canvas"] .react-flow__node');
      if (node && lost) {
        node.focus({ preventScroll: true });
        focused = true;
      }
      if (++frames < 90) raf = requestAnimationFrame(tryFocus);
    };
    tryFocus();
    return () => cancelAnimationFrame(raf);
  }, [projectId]);

  // Esc closes the overlay first (13 §6), else the Element panel (DL-71). A dialog or field handling its own Esc is left alone.
  useEffect(() => {
    if (overlayTakeId === null && rightPanel !== 'element' && rightPanel !== 'script') return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const target = escapeTarget(overlayTakeId, rightPanel, dialogOrMenuOpen());
      if (target === 'overlay') closeOverlay();
      else if (target === 'element') select(null);
      else if (target === 'script') closeScriptPanelFocusOpen();
    };
    // Capture phase: a dialog or menu that closes on this same Esc is still in the DOM when this runs.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [overlayTakeId, rightPanel]);

  const goHome = (): void => {
    if (projectId === null) return closeProject();
    void leaveProject(getKine(), projectId, closeProject).then((err) => setCloseError(err ? err.message : null));
  };

  let body;
  if (projectId === null) {
    body = <EmptyState icon={<Icon name="home" size={16} />} title="No film open" />;
  } else if (error !== null) {
    body = (
      <div
        role="alert"
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--spacing-3)', padding: 'var(--spacing-5)' }}
      >
        <EmptyState icon={<Icon name="alert" size={16} />} title="Couldn't load the film" subtitle={error.message} />
        <Button onPress={retry}>Retry</Button>
      </div>
    );
  } else {
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
        {/* The Canvas/List switch floats over the top-left of the canvas (owner 2026-12-06, amends A-U5-T06-3). */}
        {view === 'editor' ? (
          <Suspense fallback={null}>
            <EditorScreen projectId={projectId} toolbarStart={<ViewSwitch view={view} onChange={setView} />} />
          </Suspense>
        ) : (
        <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
          {view === 'list' ? <ProjectList /> : <RootCanvas projectId={projectId} />}
          <div
            data-testid="view-switch"
            style={{ position: 'absolute', top: 'var(--spacing-3)', left: 'var(--spacing-3)', zIndex: 10, padding: 'var(--spacing-1)', background: 'var(--surface-card)', border: '1px solid var(--border)', /* kine-allow: hairline */ borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-node)' }}
          >
            <ViewSwitch view={view} onChange={setView} />
          </div>
        </div>
        )}
      </div>
    );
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
          ...(projectId === null
            ? {}
            : {
                panels: {
                  outlineShown: !outlineCollapsed,
                  rightShown: !rightCollapsed,
                  rightVisible: hasSelection,
                  onToggleOutline: () => toggle('outline'),
                  onToggleRight: () => toggle('right'),
                },
              }),
        }}
        banners={banners}
        left={projectId === null || outlineCollapsed ? undefined : <OutlineAside tree />}
        status={status}
      >
        {/* The content area is a column: an alert row when present, then the canvas and right slot filling the rest. */}
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
          {closeError !== null ? (
            <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-2)', padding: 'var(--space-2) var(--space-4)' }}>
              <Badge tone="danger">{`Couldn't close the film: ${closeError}`}</Badge>
            </div>
          ) : null}
          <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
            {projectId === null ? body : <ProjectLayout panel={rightPanel} rightCollapsed={rightCollapsed}>{body}</ProjectLayout>}
          </div>
        </div>
      </AppShell>
      {projectId !== null && overlayTakeId !== null ? (
        <Suspense fallback={null}>
          <Overlay key={overlayTakeId} projectId={projectId} takeId={overlayTakeId} onClose={() => closeOverlay()} />
        </Suspense>
      ) : null}
    </>
  );
}
