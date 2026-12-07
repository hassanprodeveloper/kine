// The live card's state map (S2-T15): attempt state -> the design's video-card state (reference/canvas-node-spec.html
// "Video card: every state"), and the words the design shows for it. `badgeFor` (GenerationCard.tsx) stays the 13 §4 table
// for the sheet card and for the two states the design does not draw.
import type { VideoCardState } from '../canvas/design/VideoCard';

/** The design's card state of an attempt state; null for `cancelled` and `lost` (no design: they keep today's markup, §8). */
export function videoStateOf(state: string, preparing: boolean): VideoCardState | null {
  switch (state) {
    case 'waiting':
    case 'paused':
    case 'submitting':
    case 'unknown':
    case 'generating':
    case 'downloading':
    case 'ready':
    case 'failed':
      return state;
    case 'cancelled':
    case 'lost':
      return null;
    default:
      return preparing ? 'preparing' : 'empty';
  }
}

/** Quality label of the current take: `draft` -> "Draft 480p", `final` / `standard` -> "Final". */
export const qualityOf = (takeKind: string): string | undefined => (takeKind === 'draft' ? 'Draft 480p' : takeKind === '' ? undefined : 'Final');

/** The paused card's warning line (the design's copy for the offline pause; the other reasons keep their words). */
const PAUSED_TEXT: Record<string, string> = {
  offline: 'Offline. Resumes when you reconnect.',
  provider_paused: 'Provider paused',
  disk_full: 'Disk full',
  blocked_chain: 'Blocked by the previous shot',
  limiter: 'Waiting for slot',
};
export const pausedText = (reason: string): string | undefined => PAUSED_TEXT[reason];

/** W23: the line of a chained card that has no take yet and waits for the previous shot. */
export const chainWaitText = (prevShot: string): string => `After ${prevShot} is approved`;

/** The waiting card's line: "After SH03 is approved" when it waits for the previous shot in its chain. */
export function waitingText(reason: string, prevShot: string): string | undefined {
  if (reason === 'blocked_chain') return prevShot === '' ? 'Blocked by the previous shot' : `After ${prevShot} is approved`;
  if (reason === 'limiter') return 'Waiting for slot';
  return undefined;
}

/** The card's elapsed clock as the design draws it, "0:42" (minutes keep counting past 59). */
export function clockLabel(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** V14-T11: the flag line of a card whose model is deprecated or gone from the catalogue. */
export const modelHealthText = (h: 'deprecated' | 'removed' | 'ok'): string => (h === 'deprecated' ? 'Model deprecated' : h === 'removed' ? 'Model removed' : '');
