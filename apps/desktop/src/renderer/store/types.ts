import type { AppSettings, AppSnapshot, Event, LlmStatusEvent, Stream } from '@kine/schema';

export type Screen = 'onboarding' | 'home' | 'project';
export type EntityMap = Record<string, Record<string, unknown>>;

export interface AppSlice {
  loaded: boolean;
  settings: AppSettings | null;
  providers: AppSnapshot['providers'];
  llm: LlmStatusEvent | null;
  connectivity: null;
  providerStates: Record<string, { state: 'ok' | 'paused'; reason: string | null }>;
}

export interface KineState {
  /** Normalized entities per slice name (Q-1-51), patches merged per id. */
  entities: EntityMap;
  streams: Record<string, number>;
  loaded: { scenes: string[] };
  /**
   * `projectId`: the open project (Q-1-89); set by `openProject`, cleared by `closeProject`.
   * `sceneId`: the open scene shots canvas (13 §3, Q-1-116); null = root canvas.
   * `overlayTakeId`: the take shown in the detail overlay (13 §6, Q-1-119); null = closed.
   */
  ui: { screen: Screen; projectId: string | null; sceneId: string | null; overlayTakeId: string | null };
  app: AppSlice;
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
