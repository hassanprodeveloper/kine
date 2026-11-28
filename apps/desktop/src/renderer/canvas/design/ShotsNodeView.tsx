// Shots node (canvas-nodes.md): one per scene, a k-vstrip of video cards in script order with a k-vlink
// between cards (link glyph when the card is chained to the previous shot). Footer: approved count, actions.
import { Fragment } from 'react';
import { Icon } from '../../shell/icons';
import type { BadgeSpec } from './Badge';
import { NodeFrame, type NodeViewProps } from './NodeFrame';
import { VideoCard, type VideoCardProps } from './VideoCard';

export interface ShotCardSpec extends VideoCardProps {
  /** Chained to the previous shot: the link before this card shows the chain glyph. */
  chained?: boolean;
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
  /** "8 of 8 approved". */
  summary: string;
  /** Absent while the scene is being split (no buttons). */
  actions?: ShotsActions;
  onGenerateDrafts?(): void;
  onFinalize?(): void;
}

export function ShotsNodeView({ title, sub, badge, cards, summary, actions, onGenerateDrafts, onFinalize, ...view }: ShotsNodeViewProps) {
  return (
    <NodeFrame {...view} kind="shots" ports={{ in: true, out: true }} icon="film" title={title} sub={sub} badge={badge}>
      <div style={{ flex: 1 }}>
        <div className="k-vstrip">
          {cards.map(({ chained, ...card }, i) => (
            <Fragment key={card.shotId}>
              {i > 0 && <span className="k-vlink">{chained === true && <Icon name="link" size={13} />}</span>}
              <VideoCard {...card} />
            </Fragment>
          ))}
        </div>
      </div>
      <div className="k-node__foot">
        <span className="k-node__sub">{summary}</span>
        <span className="k-spacer" />
        {actions !== undefined && (
          <>
            <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={actions.draftsDisabled} onClick={onGenerateDrafts}>
              Generate drafts
            </button>{' '}
            <button
              className={`k-btn k-btn--${actions.finalizeVariant} k-btn--sm`}
              type="button"
              disabled={actions.finalizeDisabled}
              onClick={onFinalize}
            >
              Finalize approved
            </button>
          </>
        )}
      </div>
    </NodeFrame>
  );
}
