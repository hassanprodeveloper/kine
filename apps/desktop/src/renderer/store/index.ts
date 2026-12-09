import { useStore } from 'zustand';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { applyFrame, applyReset, initialApp, initialEntities } from './apply-frame';
import type { KineState, RightPanel, Selection } from './types';

export { applyFrame, applyReset };
export { connectStore, loadAppSnapshot, screenFor } from './app-snapshot';
export type { KineState, RightPanel, Screen, Selection } from './types';

export function createKineStore(): StoreApi<KineState> {
  return createStore<KineState>(() => ({
    entities: initialEntities(),
    streams: {},
    loaded: { scenes: [] },
    ui: { screen: 'home', projectId: null, overlayTakeId: null, selection: null, rightPanel: null, elementSubjectId: null, approveSceneId: null, scriptPanel: null, sceneEditDraft: null, outlineCollapsed: false, rightPanelCollapsed: false, openTabs: [], view: 'canvas', setupSkipped: false },
    app: initialApp(),
    progress: {},
    sheetDrafts: {},
  }));
}

export const kineStore = createKineStore();

/** Field selector over one entity: `useEntity('attempts', id, a => a?.state)`. */
export function useEntity<T = unknown, R = T | undefined>(
  type: string,
  id: string,
  selector: (entity: T | undefined) => R = (e) => e as R,
): R {
  return useStore(kineStore, (s) => selector(s.entities[type]?.[id] as T | undefined));
}

export function useKine<R>(selector: (s: KineState) => R): R {
  return useStore(kineStore, selector);
}

/** Open-project navigation (Q-1-89, parent stub). The project stream itself is loaded by the canvas (1.19). */
export function openProject(projectId: string, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId, overlayTakeId: null, selection: null, rightPanel: null, elementSubjectId: null, approveSceneId: null, scriptPanel: null, sceneEditDraft: null, openTabs: s.ui.openTabs.includes(projectId) ? s.ui.openTabs : [...s.ui.openTabs, projectId] } }));
}

export function closeProject(store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, screen: 'home', projectId: null, overlayTakeId: null, selection: null, rightPanel: null, elementSubjectId: null, approveSceneId: null, scriptPanel: null, sceneEditDraft: null } }));
}

/** Sidebar destinations (G6): Home, Providers and Skills replace the current screen; an open project stays registered, its tab is not kept (DL-65, A-62). */
export function openDestination(destination: 'home' | 'providers' | 'skills' | 'settings', store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, screen: destination, projectId: null, overlayTakeId: null, selection: null, rightPanel: null, elementSubjectId: null, approveSceneId: null, scriptPanel: null, sceneEditDraft: null } }));
}

/** Skip for now (O3): opens Home without completing setup (`onboarding.completedAt` stays null); the flag lasts for the session. */
export function skipSetup(store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, setupSkipped: true, screen: 'home', projectId: null, overlayTakeId: null, selection: null, rightPanel: null, elementSubjectId: null, approveSceneId: null, scriptPanel: null, sceneEditDraft: null } }));
}

/** Clears the skip flag and shows the setup again (the "Finish setup" banner link, S6-T14). */
export function reopenSetup(store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, setupSkipped: false, screen: 'onboarding' } }));
}

/** Detail overlay (13 §6, Q-1-119, parent stub): the shot card opens it for its current take; Esc closes. */
export function openOverlay(takeId: string, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, overlayTakeId: takeId } }));
}

export function closeOverlay(store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, overlayTakeId: null } }));
}

/** The right slot a selection opens: a scene opens the scene panel, a node or card the inspector (canvas-nodes.md). */
export function rightPanelFor(selection: Selection | null): RightPanel {
  if (selection === null) return null;
  if (selection.kind === 'element') return 'element';
  return selection.kind === 'scene' ? 'scene' : 'inspector';
}

/** Selects a node, scene or card on the project screen (null clears) and sets the right slot to match. */
export function select(selection: Selection | null, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, selection, rightPanel: rightPanelFor(selection), elementSubjectId: selection?.kind === 'element' ? selection.id : null, scriptPanel: null } }));
}

/** V14-T16, DL-134: switches the project screen between the canvas, the list and the editor; a view change sends no command. The editor clears the selection and the right slot (A-E0-9). */
export function setView(view: 'canvas' | 'list' | 'editor', store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: view === 'editor' ? { ...s.ui, view, selection: null, rightPanel: null, elementSubjectId: null, scriptPanel: null } : { ...s.ui, view } }));
}

/** DL-82: collapses or shows the Outline aside (`outline`) or the right slot (`right`); the selection is untouched. */
export function setPanelCollapsed(which: 'outline' | 'right', collapsed: boolean, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, ...(which === 'outline' ? { outlineCollapsed: collapsed } : { rightPanelCollapsed: collapsed }) } }));
}

/** Opens (a scene id) or closes (null) the approve-scene confirmation (R3). */
export function setApproveScene(sceneId: string | null, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, approveSceneId: sceneId } }));
}

/** Sets the Edit with Claude draft of a scene panel (R2, A-34); null clears it. */
export function setSceneEditDraft(draft: { sceneId: string; text: string } | null, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, sceneEditDraft: draft } }));
}

/** DL-133 (2): opens the Script panel in the right slot for a script node (selects it, no Element subject). */
export function openScriptPanel(nodeId: string, opts?: { versionId?: string | null; mode?: 'view' | 'paste' | 'edit' }, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({
    ui: { ...s.ui, selection: { kind: 'node', id: nodeId }, rightPanel: 'script', elementSubjectId: null, scriptPanel: { nodeId, versionId: opts?.versionId ?? null, mode: opts?.mode ?? 'view' } },
  }));
}

/** Closes the Script panel and clears the selection with it. */
export function closeScriptPanel(store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => ({ ui: { ...s.ui, selection: null, rightPanel: null, scriptPanel: null } }));
}

/** Picks the version the open Script panel shows. */
export function setScriptPanelVersion(versionId: string, store: StoreApi<KineState> = kineStore): void {
  store.setState((s) => (s.ui.scriptPanel === null ? s : { ui: { ...s.ui, scriptPanel: { ...s.ui.scriptPanel, versionId } } }));
}
