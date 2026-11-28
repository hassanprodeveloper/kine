// Script node (canvas-nodes.md): mono preview, counts, read-only note once approved. In and out ports.
import { Icon } from '../../shell/icons';
import type { BadgeSpec } from './Badge';
import { NodeFrame, type NodeViewProps } from './NodeFrame';

/** One run of the mono preview; `strong` runs are sluglines and character cues. Newlines are kept. */
export interface ScriptRun {
  text: string;
  strong?: boolean;
}

export interface ScriptNodeViewProps extends NodeViewProps {
  badge: BadgeSpec;
  preview: readonly ScriptRun[];
  /** "64 scenes", "6 characters", "14 locations". */
  counts: readonly string[];
  /** Approved: shows the read-only note. */
  locked: boolean;
  /** False hides "Duplicate as new version" (the live node while Q3 is open, S4-T21). Default true, as drawn. */
  duplicate?: boolean;
  /** Optional wrapper class around the preview (the live node bounds and scrolls it); the static fixture sets none. */
  previewClass?: string;
  onDuplicate?(): void;
  onOpen?(): void;
}

export function ScriptNodeView({ badge, preview, counts, locked, duplicate = true, previewClass, onDuplicate, onOpen, ...view }: ScriptNodeViewProps) {
  const doc = (
    <div className="k-doc" data-testid="script-preview">
      {preview.map((r, i) => (r.strong === true ? <b key={i}>{r.text}</b> : r.text))}
    </div>
  );
  return (
    <NodeFrame {...view} kind="script" ports={{ in: true, out: true }} icon="script" title="Script" badge={badge}>
      <div className="k-node__body">
        {/* Plain text on purpose: the script is never rendered as HTML (12 §1). */}
        {previewClass === undefined ? doc : <div className={previewClass}>{doc}</div>}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {counts.map((c) => (
            <span className="k-mini" key={c}>
              {c}
            </span>
          ))}
        </div>
        {locked && (
          <div className="k-node__line">
            <Icon name="lock" size={12} aria-label="Script locked" data-testid="script-lock" />
            Read-only after approval. Duplicate to change the story.
          </div>
        )}
      </div>
      <div className="k-node__foot">
        <span className="k-spacer" />
        {duplicate && (
          <>
            <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onDuplicate}>
              Duplicate as new version
            </button>{' '}
          </>
        )}
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onOpen}>
          Open
        </button>
      </div>
    </NodeFrame>
  );
}
