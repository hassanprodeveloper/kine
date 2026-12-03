// Node state -> header StatusBadge (canvas-node-spec.html node states: Preparing, Working, Ready, Failed, Interrupted,
// Approved / locked). `paused` has no node badge in the design: it borrows the video card's Paused badge (Unspecified).
import type { BadgeSpec } from '../../canvas/design/Badge';

/** The approved (locked) node badge, as the Script and Scenes nodes of canvas-full-pipeline.html draw it. */
export const APPROVED_BADGE: BadgeSpec = { tone: 'success', icon: 'lock', label: 'Approved' };

export function stateBadge(state: string | undefined): BadgeSpec {
  switch (state) {
    case 'preparing':
      return { tone: 'neutral', icon: 'loader', label: 'Preparing' };
    case 'working':
      return { tone: 'brand', icon: 'loader', label: 'Working' };
    case 'ready':
      return { tone: 'success', icon: 'check', label: 'Ready' };
    case 'failed':
      return { tone: 'danger', icon: 'alert', label: 'Failed' };
    case 'interrupted':
      return { tone: 'warning', icon: 'alert', label: 'Interrupted' };
    case 'paused':
      return { tone: 'warning', icon: 'pause', label: 'Paused' };
    default:
      return { tone: 'neutral', icon: null, label: state ?? '' };
  }
}

/** The k-node frame modifier for a state (Node.md: failed red border, interrupted amber border). */
export function stateFrame(state: string | undefined): 'failed' | 'interrupted' | undefined {
  return state === 'failed' || state === 'interrupted' ? state : undefined;
}
