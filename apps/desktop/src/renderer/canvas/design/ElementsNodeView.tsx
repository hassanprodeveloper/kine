// Elements node (DL-70, 13 §4 `elements`): one node on the root canvas with Characters, Locations and Props sections of cards.
// Pure props, like SheetNodeView: used by the live node (nodes/ElementsNode) and by the static fixtures.
// Design: `k-node` frame (the sheet width, A-79), header glyph-less "Elements" with the count as its badge, a `k-overline`
// title per section, cards from `k-thumb` + `k-badge`, `k-node__line` for a card's note. A pressed card has the brand-mark border.
import type { ReactNode } from 'react';
import { GridList, GridListItem } from '../../ui/kit';
import { Icon, type IconKey } from '../../shell/icons';
import { Badge, type BadgeSpec } from './Badge';
import { NodeFrame, type NodeViewProps } from './NodeFrame';
import css from './ElementsNodeView.module.css';

export interface ElementsSection {
  key: string;
  title: string;
  /** Number of cards; a section with none is not drawn. */
  count: number;
  cards: ReactNode;
}

export interface ElementsNodeViewProps extends NodeViewProps {
  count: number;
  sections: readonly ElementsSection[];
}

export function ElementsNodeView({ count, sections, ...view }: ElementsNodeViewProps) {
  return (
    <NodeFrame {...view} kind="sheet" ports={{ in: true, out: true }} icon={null} title="Elements" badge={{ tone: 'neutral', icon: null, label: String(count) }}>
      <div className="k-node__body">
        {sections
          .filter((s) => s.count > 0)
          .map((s) =>
            s.title === '' ? (
              <div key={s.key}>{s.cards}</div>
            ) : (
            <div key={s.key} data-testid="elements-section" data-section={s.key} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-2)' }}>
              <div className="k-overline" data-part="overline">{s.title}</div>
              <GridList aria-label={s.title} layout="stack" selectionMode="none" className={`react-aria-GridList ${css['list'] ?? ''}`}>
                {s.cards}
              </GridList>
            </div>
            ),
          )}
      </div>
    </NodeFrame>
  );
}

export interface ElementCardViewProps {
  name: string;
  /** SCREEN-MAP key of the kind glyph; null draws none. */
  icon: IconKey | null;
  badge: BadgeSpec;
  /** Image URL of the thumbnail; '' draws the placeholder. */
  thumbSrc: string;
  pressed?: boolean;
  onPress?(): void;
  /** A control at the end of the card (the live card's Delete button). */
  action?: ReactNode;
}

export function ElementCardView({ name, icon, badge, thumbSrc, pressed = false, onPress, action }: ElementCardViewProps) {
  return (
    <GridListItem
      id={name}
      textValue={name}
      className={`react-aria-GridListItem nodrag ${css['card'] ?? ''}`}
      data-testid="element-card"
      // RAC writes its own transient `data-pressed` after the props; the card's selected mark is set on the DOM item here.
      render={(dom) => <div {...dom} data-pressed={pressed ? 'true' : undefined} />}
      {...(onPress !== undefined ? { onAction: onPress } : {})}
    >
      <span className="k-thumb" data-testid="element-thumb" data-src={thumbSrc === '' ? undefined : thumbSrc}>
        {thumbSrc === '' ? <Icon name="image" size={14} /> : <img src={thumbSrc} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} />}
      </span>
      <span className={`k-node__line ${css['name'] ?? ''}`}>
        {icon !== null && <Icon name={icon} size={13} />}
        {name}
      </span>
      <Badge {...badge} />
      {action !== undefined && <span className={css['action']}>{action}</span>}
    </GridListItem>
  );
}
