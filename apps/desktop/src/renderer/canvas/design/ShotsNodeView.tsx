// Shots node (canvas-nodes.md): one per scene, a k-vstrip of video cards in script order with a k-vlink
// between cards (link glyph when the card is chained to the previous shot). Footer: approved count, actions.
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Icon } from '../../shell/icons';
import { Button } from '../../ui/kit';
import type { BadgeSpec } from './Badge';
import { NodeFrame, type NodeViewProps } from './NodeFrame';
import styles from './ShotsStrip.module.css';
import { VideoCard, type VideoCardProps } from './VideoCard';

export interface ShotCardSpec extends VideoCardProps {
  /** Chained to the previous shot: the link before this card shows the chain glyph. */
  chained?: boolean;
}

/** One live card in the strip: the app's own k-vcard (GenerationCard) in place of a fixture VideoCard. */
export interface ShotsStripItem {
  key: string;
  /** Chained to the previous shot: the link before this card shows the chain glyph. */
  chained?: boolean;
  card: ReactNode;
}

export interface ShotsActions {
  draftsDisabled: boolean;
  finalizeDisabled: boolean;
  /** The reference draws Finalize approved as outline once it can run, secondary otherwise. */
  finalizeVariant: 'secondary' | 'outline';
}

export interface ShotsNodeViewProps extends NodeViewProps {
  /** "S01 · Harbour at dawn". */
  title: string;
  /** "8 shots · 1:32" or "Splitting scene". */
  sub: string;
  badge: BadgeSpec;
  cards: readonly ShotCardSpec[];
  /** Live cards; when given they fill the strip instead of `cards`. */
  items?: readonly ShotsStripItem[];
  /** "8 of 8 approved". */
  summary: string;
  /** Absent while the scene is being split (no buttons). */
  actions?: ShotsActions;
  onGenerateDrafts?(): void;
  onFinalize?(): void;
  /** Third footer button (A-V17-T13-1): Claude writes the shot prompts of the scene. */
  onWritePrompts?(): void;
  writePromptsBusy?: boolean;
  /** A-V17-T18-1: footer Add shot button and the inline form it opens (live nodes only). */
  onAddShot?(): void;
  addForm?: ReactNode;
  /** A-V17-T18-2: refusal of a card menu action. */
  error?: string;
  /** Tooltip of Generate drafts (the blocked reason while disabled). */
  draftsTitle?: string;
  /** failed / interrupted: the footer shows Retry (`node.retry`); the strip keeps its output. */
  onRetry?(): void;
  retryBusy?: boolean;
  /** Node.md: failed red border, interrupted amber border. */
  frame?: 'failed' | 'interrupted';
}

type StripBox = { scrollWidth: number; clientWidth: number; scrollLeft: number };

/** W22: the sideways amount a wheel event scrolls the strip by; 0 leaves the event to the canvas (vertical pan, strip fits, already at that end). */
export function stripWheelDelta(e: { deltaX: number; deltaY: number; shiftKey: boolean }, box: StripBox): number {
  // A thumb swipe is rarely level, so a sideways lean is enough (|dx| > |dy| / 2); anything steeper is a vertical pan.
  const dx = e.deltaX !== 0 && Math.abs(e.deltaX) * 2 > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
  const max = box.scrollWidth - box.clientWidth;
  if (dx === 0 || max <= 0) return 0;
  if ((dx < 0 && box.scrollLeft <= 0) || (dx > 0 && box.scrollLeft >= max - 1)) return 0;
  return dx;
}

/** The last card is in view (or everything fits): the right-edge fade is dropped. */
export const stripAtEnd = (box: StripBox): boolean => box.scrollLeft >= box.scrollWidth - box.clientWidth - 1;

/** The strip's own wheel listener runs before the canvas pane's (bubbling), so a sideways swipe scrolls the strip, not the canvas.
 *  The strip is not rendered below 40% zoom (C7), so the listener follows the element: a callback ref, not a mount-time effect. */
function useSidewaysStrip() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (el === null) return;
    const mark = (): void => el.setAttribute('data-at-end', String(stripAtEnd(el)));
    const onWheel = (e: WheelEvent): void => {
      const dx = stripWheelDelta(e, el);
      if (dx === 0) return;
      e.preventDefault();
      e.stopPropagation();
      el.scrollLeft += dx;
    };
    mark();
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('scroll', mark, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mark);
    ro?.observe(el);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('scroll', mark);
      ro?.disconnect();
    };
  }, [el]);
  return setEl;
}

export function ShotsNodeView({ title, sub, badge, cards, items, summary, actions, onGenerateDrafts, onFinalize, onWritePrompts, writePromptsBusy, onAddShot, addForm, error, draftsTitle, onRetry, retryBusy, frame, ...view }: ShotsNodeViewProps) {
  const stripRef = useSidewaysStrip();
  const strip: readonly ShotsStripItem[] = items ?? cards.map(({ chained, ...card }) => ({ key: card.shotId, chained: chained === true, card: <VideoCard {...card} /> }));
  return (
    <NodeFrame {...view} {...(frame === undefined ? {} : { frame })} kind="shots" ports={{ in: true, out: true }} icon="film" title={title} sub={sub} badge={badge}>
      <div style={{ flex: 1 }}>
        <div ref={stripRef} className={`k-vstrip ${styles['scroll']} nodrag`} data-testid="shots-strip">
          {strip.map(({ key, chained, card }, i) => (
            <Fragment key={key}>
              {i > 0 && <span className="k-vlink">{chained === true && <Icon name="link" size={13} />}</span>}
              {card}
            </Fragment>
          ))}
        </div>
      </div>
      {addForm}
      {error === undefined ? null : (
        <div className="k-field__help k-field--error" role="alert">
          {error}
        </div>
      )}
      <div className="k-node__foot">
        <span className="k-node__sub">{summary}</span>
        <span className="k-spacer" />
        {frame !== undefined && onRetry !== undefined && (
          <Button variant="primary" size="sm" isDisabled={retryBusy === true} onPress={onRetry}>
            Retry
          </Button>
        )}
        {actions !== undefined && (
          <>
            {onAddShot !== undefined && (
              <Button variant="quiet" size="sm" onPress={onAddShot}>
                Add shot
              </Button>
            )}
            {onWritePrompts !== undefined && (
              <Button variant="quiet" size="sm" isDisabled={writePromptsBusy === true} onPress={onWritePrompts}>
                Write prompts
              </Button>
            )}
            <Button variant="secondary" size="sm" isDisabled={actions.draftsDisabled} {...(draftsTitle === undefined ? {} : { title: draftsTitle })} onPress={onGenerateDrafts}>
              Generate drafts
            </Button>
            <Button variant={actions.finalizeVariant === 'outline' ? 'primary' : 'secondary'} size="sm" isDisabled={actions.finalizeDisabled} onPress={onFinalize}>
              Finalize approved
            </Button>
          </>
        )}
      </div>
    </NodeFrame>
  );
}
