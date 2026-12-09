import type { AppSettings, AppSnapshot, AppUpdateAvailableEvent, Event, LlmStatusEvent, LlmUsageLimits, Stream } from '@kine/schema';

export type Screen = 'onboarding' | 'home' | 'project' | 'providers' | 'skills' | 'settings';

/** What is selected on the project screen: a canvas node, a scene (Scenes node row), a card or an element (an Elements node card, id = the subject id). */
export interface Selection {
  kind: 'node' | 'scene' | 'card' | 'element';
  id: string;
}

/** The project screen's right slot (canvas-app-view.html): the inspector, the 420 px scene or Element panel (DL-71), or nothing. */
export type RightPanel = 'inspector' | 'scene' | 'element' | 'script' | null;
export type EntityMap = Record<string, Record<string, unknown>>;

export interface AppSlice {
  loaded: boolean;
  settings: AppSettings | null;
  providers: AppSnapshot['providers'];
  llm: LlmStatusEvent | null;
  /** DL-81: the latest Claude Code usage reading; null until the first one. */
  usage: LlmUsageLimits | null;
  connectivity: null;
  /** V15-T02: the newest release `app.updateAvailable` reported; absent until one arrives. */
  updateAvailable?: AppUpdateAvailableEvent;
  providerStates: Record<string, { state: 'ok' | 'paused'; reason: string | null }>;
}

export interface KineState {
  /** Normalized entities per slice name (Q-1-51), patches merged per id. */
  entities: EntityMap;
  streams: Record<string, number>;
  loaded: { scenes: string[] };
  /**
   * `projectId`: the open project (Q-1-89); set by `openProject`, cleared by `closeProject`.
   * `overlayTakeId`: the take shown in the detail overlay (13 §6, Q-1-119); null = closed.
   * `selection`: the selected node, scene or card on the project screen; null = nothing selected.
   * `rightPanel`: what the project screen's right slot shows, set together with `selection` (`select`).
   * `approveSceneId`: the scene whose approve confirmation is open (R3, W19); null = closed. Set by the scene panel's Approve,
   * cleared by Cancel and after `scene.approve`, so a live seed can open it.
   */
  ui: {
    screen: Screen;
    projectId: string | null;
    overlayTakeId: string | null;
    selection: Selection | null;
    rightPanel: RightPanel;
    /** The subject the Element panel shows (DL-71); set with an `element` selection, null otherwise. */
    elementSubjectId: string | null;
    approveSceneId: string | null;
    /** DL-133 (2): the Script panel in the right slot: the script node it opened from, the version it shows (null = the node's shown version) and its mode; null = closed. */
    scriptPanel: { nodeId: string; versionId: string | null; mode: 'view' | 'paste' | 'edit' } | null;
    /** DL-82: the Outline aside / right slot are collapsed; read from app settings on start, written by `setPanelCollapsed`. */
    outlineCollapsed: boolean;
    rightPanelCollapsed: boolean;
    /** V14-T16, DL-134: the project screen's view, Canvas, List or Editor; session-only, never stored. */
    view: 'canvas' | 'list' | 'editor';
    /** V14-T14: project ids open as tabs, in order; persisted in app settings `ui.openTabs`. */
    openTabs: string[];
    /** The Edit with Claude draft of the open scene panel (R2, A-34); null = none. Cleared when a project opens or closes. */
    sceneEditDraft: { sceneId: string; text: string } | null;
    /** Skip for now (O3): the setup was skipped in this session; `screenFor` then keeps Home. Session-only, never stored (Q26). */
    setupSkipped: boolean;
  };
  app: AppSlice;
  /** Generate-sheet drafts by `lookId` (DL-85, S12-T04); see `sheet-drafts.ts`. */
  sheetDrafts: Record<string, import('./sheet-drafts').SheetDraft>;
  /** Volatile progress ticks (seq 0), kept apart from entities (13 §7). */
  progress: Record<string, unknown>;
}

/** Working copy handed to entity handlers: only slices touched by the frame are cloned. */
export type Draft = Record<string, Record<string, unknown>>;

export interface EntitySlice {
  name: string;
  initial: Record<string, unknown>;
  handlers: Record<string, (draft: Draft, event: Event) => void>;
}

export type FrameLike = { stream: Stream; fromSeq: number; toSeq: number; events: Event[] };
