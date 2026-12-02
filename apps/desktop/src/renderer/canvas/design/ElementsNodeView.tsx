// Elements node (DL-70, 13 §4 `elements`): one node on the root canvas with Characters, Locations and Props sections of cards.
// Pure props, like SheetNodeView: used by the live node (nodes/ElementsNode) and by the static fixtures.
// Design: `k-node` frame (the sheet width, A-79), header glyph-less "Elements" with the count as its badge, a `k-overline`
// title per section, cards from `k-thumb` + `k-badge`, `k-node__line` for a card's note. A pressed card has the brand-mark border.
import type { ReactNode } from 'react';
import { Icon, type IconKey } from '../../shell/icons';
import { Badge, type BadgeSpec } from './Badge';
import { NodeFrame, type NodeViewProps } from './NodeFrame';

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
          .map((s) => (
            <div key={s.key} data-testid="elements-section" data-section={s.key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="k-overline">{s.title}</div>
              {s.cards}
            </div>
          ))}
      </div>
    </NodeFrame>
  );
}

export interface ElementCardViewProps {
  name: string;
  /** SCREEN-MAP key of the kind glyph; null draws none (map-pin and package have no key, Q16). */
  icon: IconKey | null;
  badge: BadgeSpec;
  /** Image URL of the thumbnail; '' draws the placeholder. */
  thumbSrc: string;
  pressed?: boolean;
  onPress?(): void;
}

export function ElementCardView({ name, icon, badge, thumbSrc, pressed = false, onPress }: ElementCardViewProps) {
  return (
    <button
      type="button"
      className="nodrag"
      data-testid="element-card"
      data-pressed={pressed ? 'true' : undefined}
      onClick={onPress}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        width: '100%',
        padding: 6,
        textAlign: 'left',
        cursor: 'pointer',
        background: 'var(--surface-card)',
        color: 'var(--text)',
        border: `1px solid ${pressed ? 'var(--brand-mark)' : 'var(--border)'}`,
        borderRadius: 'var(--radius-sm)',
      }}
    >
      <span className="k-thumb" data-testid="element-thumb" data-src={thumbSrc === '' ? undefined : thumbSrc}>
        {thumbSrc === '' ? <Icon name="image" size={14} /> : <img src={thumbSrc} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} />}
      </span>
      <span className="k-node__line" style={{ flex: 1, minWidth: 0 }}>
        {icon !== null && <Icon name={icon} size={13} />}
        {name}
      </span>
      <Badge {...badge} />
    </button>
  );
}
