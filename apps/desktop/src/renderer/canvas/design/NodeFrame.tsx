// The k-node frame shared by every canvas node (Node.md, canvas-nodes.md): handles, header, then body and footer.
// Level of detail (C7): with `lod` the node renders its header only (icon, title, badge).
import type { CSSProperties, ReactNode } from 'react';
import { Icon, type IconKey } from '../../shell/icons';
import { Badge, type BadgeSpec } from './Badge';
import { Handle } from './Handle';

export type NodeKind = 'idea' | 'script' | 'sheet' | 'scenes' | 'shots' | 'film' | 'film-settings' | 'editor';

/** Canvas position at 100% zoom; `height` is the fixed height some reference nodes carry. */
export interface NodePosition {
  x: number;
  y: number;
  height?: number;
}

/** Props every node view takes. */
export interface NodeViewProps {
  id?: string;
  position?: NodePosition;
  selected?: boolean;
  /** Below 40% zoom: header only, no video cards, sheet images or thumbnails. */
  lod?: boolean;
}

export interface NodeFrameProps extends NodeViewProps {
  kind: NodeKind;
  ports: { in?: boolean; out?: boolean };
  /** SCREEN-MAP key; null draws no glyph (the reference glyph has no key). */
  icon: IconKey | null;
  title: string;
  sub?: string;
  /** Absent: the header draws no badge (Film settings). */
  badge?: BadgeSpec;
  frame?: 'failed' | 'interrupted' | 'planned';
  children?: ReactNode;
}

export function NodeFrame(props: NodeFrameProps) {
  const { id, position, selected = false, lod = false, kind, ports, icon, title, sub, badge, frame, children } = props;
  const cls = ['k-node', `k-node--${kind}`];
  if (frame !== undefined) cls.push(`k-node--${frame}`);
  if (selected) cls.push('k-node--selected');
  let style: CSSProperties | undefined;
  if (position !== undefined) {
    style = { position: 'absolute', left: position.x, top: position.y };
    if (position.height !== undefined && !lod) {
      style = { ...style, height: position.height, display: 'flex', flexDirection: 'column' };
    }
  }
  return (
    <div className={cls.join(' ')} style={style} data-node={id} data-kind={kind} data-frame={frame} data-selected={selected} data-lod={lod ? '' : undefined}>
      {ports.in === true && <Handle side="in" />}
      {ports.out === true && <Handle side="out" />}
      <div className="k-node__head" data-part="head">
        {icon !== null && (
          <span style={{ color: 'var(--text-secondary)' }}>
            <Icon name={icon} size={16} />
          </span>
        )}
        <span className="k-node__title" data-part="title">{title}</span>
        {sub !== undefined && !lod && <span className="k-node__sub">{sub}</span>}
        {badge !== undefined && <Badge {...badge} />}
      </div>
      {!lod && children}
    </div>
  );
}
