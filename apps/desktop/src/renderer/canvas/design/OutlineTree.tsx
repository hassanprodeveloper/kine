// The canvas outline, k-tree (OutlineTree.md; markup from reference/canvas-app-view.html).
// Pipeline stages, then scenes, then shots, indented 16px per level, a state dot at the right.
// Kit Tree (single selection, type-ahead). Selecting a row asks the canvas to pan to that node (C8).
import { useMemo, useRef, useState } from 'react';
import type { Key, Selection } from 'react-aria-components';
import { Tree, TreeItem, TreeItemContent } from '../../ui/kit';
import { Icon, type IconKey } from '../../shell/icons';
import styles from './OutlineTree.module.css';

/** Dot colour per state, as the reference draws it: ready `success`, running `brand-mark`. No dot when absent. */
export type OutlineState = 'ok' | 'run';

const DOT: Record<OutlineState, string> = { ok: 'var(--success)', run: 'var(--brand-mark)' };

/** The rows' own disclosure glyphs: the kit Tree draws the one chevron on rows that have children; a row without children draws its own icon in that same column (no chevron: it cannot expand). */
const DISCLOSURE: ReadonlySet<IconKey> = new Set<IconKey>(['chevr', 'chevd']);

export interface OutlineRow {
  /** The canvas node this row stands for; passed to `onSelect`. */
  id: string;
  label: string;
  /** SCREEN-MAP key; null draws no glyph (the reference glyph has no key). */
  icon: IconKey | null;
  /** 0 pipeline stage, 1 scene, 2 shot. */
  depth: 0 | 1 | 2;
  state?: OutlineState;
}

export interface OutlineTreeProps {
  rows: readonly OutlineRow[];
  selectedId: string | null;
  /** Select the row and pan the canvas to its node. */
  onSelect(id: string): void;
  /** Rows in `actionIds` act only on an explicit action (a click, Enter or Space), never when focus alone moves selection onto them. */
  actionIds?: ReadonlySet<string>;
  onAction?(id: string): void;
}

interface OutlineNode {
  row: OutlineRow;
  children: OutlineNode[];
}

/** Nest the flat rows by depth (stage → scenes → shots), keeping their order. */
function nest(rows: readonly OutlineRow[]): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: OutlineNode[] = [];
  for (const row of rows) {
    const node: OutlineNode = { row, children: [] };
    stack.length = Math.min(stack.length, row.depth);
    const parent = stack[stack.length - 1];
    if (parent === undefined) roots.push(node);
    else parent.children.push(node);
    stack.push(node);
  }
  return roots;
}

function parentIds(nodes: readonly OutlineNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.children.length > 0) out.push(n.row.id);
    parentIds(n.children, out);
  }
  return out;
}

function renderNode(n: OutlineNode) {
  const r = n.row;
  return (
    <TreeItem key={r.id} id={r.id} textValue={r.label} hasChildItems={n.children.length > 0} data-outline={r.id}>
      <TreeItemContent>
        {n.children.length === 0 && r.icon !== null && !DISCLOSURE.has(r.icon) && (
          <span className={styles['slot']} aria-hidden="true">
            <Icon name={r.icon} size={15} />
          </span>
        )}
        <span className="k-tree__label">{r.label}</span>
        {r.state !== undefined && <span className="k-dot" style={{ color: DOT[r.state] }} />}
      </TreeItemContent>
      {n.children.length > 0 ? n.children.map(renderNode) : null}
    </TreeItem>
  );
}

export function OutlineTree({ rows, selectedId, onSelect, actionIds, onAction }: OutlineTreeProps) {
  const pointer = useRef(false);
  const nodes = useMemo(() => nest(rows), [rows]);
  // Every parent starts expanded, including parents that appear later; only the user's collapses are remembered.
  const [collapsed, setCollapsed] = useState<ReadonlySet<Key>>(new Set());
  const expanded = useMemo(() => new Set(parentIds(nodes).filter((id) => !collapsed.has(id))), [nodes, collapsed]);
  const onSelection = (keys: Selection): void => {
    if (keys === 'all') return;
    const id = [...keys][0];
    if (id === undefined) return;
    if (actionIds?.has(String(id))) {
      if (pointer.current) onAction?.(String(id)); // a click is explicit; an arrow or Tab onto the row is not
      return;
    }
    if (String(id) !== selectedId) onSelect(String(id));
  };
  const act = (id: string): void => (actionIds?.has(id) ? onAction?.(id) : onSelect(id));
  return (
    // display:contents: the wrapper only learns whether the last input was a pointer or a key; it draws nothing.
    <div style={{ display: 'contents' }} onPointerDownCapture={() => { pointer.current = true; }} onKeyDownCapture={(e) => {
      pointer.current = false;
      // Space selects in replace mode and never reaches the tree's onAction; on an action row it is an explicit action.
      const id = (e.target as HTMLElement).closest('[data-outline]')?.getAttribute('data-outline');
      if (e.key === ' ' && id != null && actionIds?.has(id)) onAction?.(id);
    }}>
    <Tree
      aria-label="Outline"
      className={styles['outline']}
      style={{ width: '100%', maxHeight: 'none', border: 0, background: 'transparent', padding: 0 }} // the aside is the panel surface and sets the width (240 px, F9); the kit card frame (250 px, 300 px, border, fill) is not drawn
      selectionMode="single"
      selectionBehavior="replace"
      selectedKeys={selectedId === null ? [] : [selectedId]}
      onSelectionChange={onSelection}
      onAction={(id) => act(String(id))}
      expandedKeys={expanded}
      onExpandedChange={(keys) => setCollapsed(new Set(parentIds(nodes).filter((id) => !keys.has(id))))}
    >
      {nodes.map(renderNode)}
    </Tree>
    </div>
  );
}
