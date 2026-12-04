// One film timeline on the planned clock (V12-T03, Q-V12-4). Seconds throughout.
export const TIMELINE_KINDS = ['cut', 'subtitle', 'cue', 'silence', 'title'] as const;
export type TimelineKind = (typeof TIMELINE_KINDS)[number];

interface Where { sceneId: string; shotId: string; cutOrd: number; start: number; end: number }
export type TimelineItem =
  | (Where & { kind: 'cut' })
  | (Where & { kind: 'subtitle'; text: string })
  | (Where & { kind: 'cue'; text: string; lead: number })
  | (Where & { kind: 'silence' })
  | (Where & { kind: 'title'; text: string });

/** An entry or silence that names a shot or cut the timeline has no cut for. */
export interface TimelineOrphan { kind: 'cue' | 'silence'; sceneId: string; shotId: string; cutOrd: number; start: null; text: string }

export interface Timeline { items: TimelineItem[]; orphans: TimelineOrphan[]; durationSec: number }

export interface TimelineCutInput { ord: number; startSec: number; endSec: number; dialogue: string | null }
export interface TimelineShotInput { id: string; durationSec: number; cuts: TimelineCutInput[] }
export interface TimelineSceneInput {
  id: string;
  shots: TimelineShotInput[];
  sound: import('@kine/schema').SoundPlan | null;
}
/** Scenes and shots already in `order_key` order. */
export interface TimelineInput { scenes: TimelineSceneInput[] }

export type TimelineFindingCode = 'cue_off_cut' | 'cue_orphan';
export interface TimelineFinding { code: TimelineFindingCode; sceneId: string; shotId: string; cutOrd: number; atSec: number | null; message: string }
