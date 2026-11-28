// Sheet node (canvas-nodes.md "Sheets"): one image for the selected variant, variant chips, dashed add chip,
// then the sheet's notes. In port only. Character, prop and location share this view.
import { Icon, type IconKey } from '../../shell/icons';
import type { BadgeSpec } from './Badge';
import { NodeFrame, type NodeViewProps } from './NodeFrame';
import { SheetPlaceholder } from './SheetPlaceholder';

export type SheetKind = 'character' | 'prop' | 'location';

export type SheetMedia =
  /** The reference placeholder image of the sheet type. */
  | { type: 'placeholder' }
  /** Sheet image being generated: label in the well, progress in percent. */
  | { type: 'generating'; label: string; progress: number }
  /** No sheet yet: both creation paths (Upload, Generate with AI) in place of the image. */
  | { type: 'none' };

export interface SheetLine {
  /** SCREEN-MAP key; null draws no glyph (the reference glyph has no key). */
  icon: IconKey | null;
  text: string;
  tone?: 'success';
}

export interface SheetNodeViewProps extends NodeViewProps {
  sheetKind: SheetKind;
  name: string;
  badge: BadgeSpec;
  media: SheetMedia;
  variants: ReadonlyArray<{ label: string; selected?: boolean }>;
  lines: readonly SheetLine[];
  onUpload?(): void;
  onGenerateWithAi?(): void;
}

// Header glyphs: character = user; location (map-pin) and prop (package) have no SCREEN-MAP key.
const KIND: Record<SheetKind, { icon: IconKey | null; sub: string; note: string; add: string }> = {
  character: { icon: 'user', sub: 'Character', note: 'One image: front, back, face', add: '+ Look' },
  location: { icon: null, sub: 'Location', note: 'One wide establishing image', add: '+ Variant' },
  prop: { icon: null, sub: 'Prop', note: 'One image: front, side, back, detail', add: '+ Variant' },
};

export function SheetNodeView(props: SheetNodeViewProps) {
  const { sheetKind, name, badge, media, variants, lines, onUpload, onGenerateWithAi, ...view } = props;
  const k = KIND[sheetKind];
  if (media.type === 'none') {
    return (
      <NodeFrame {...view} kind="sheet" ports={{ in: true }} icon={k.icon} title={name} sub={k.sub} badge={badge}>
        <div className="k-node__body">
          <div className="k-well k-well--empty" style={{ height: 124 }}>
            No sheet yet
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onUpload}>
              <Icon name="upload" size={15} />
              Upload
            </button>
            <button className="k-btn k-btn--outline k-btn--sm" type="button" onClick={onGenerateWithAi}>
              <Icon name="sparkle" size={15} />
              Generate with AI
            </button>
          </div>
          <div className="k-node__line">One image per variant.</div>
        </div>
      </NodeFrame>
    );
  }
  return (
    <NodeFrame {...view} kind="sheet" ports={{ in: true }} icon={k.icon} title={name} sub={k.sub} badge={badge}>
      <div className="k-node__body">
        {media.type === 'placeholder' ? (
          <>
            <SheetPlaceholder kind={sheetKind} />
            <div className="k-node__line">
              <Icon name="image" size={12} />
              {k.note}
            </div>
          </>
        ) : (
          <>
            <div className="k-well" style={{ height: 104, gridTemplateColumns: '1fr' }}>
              <div className="k-well__tile" style={{ gap: 8 }}>
                <Icon name="loader" size={20} />
                <span>{media.label}</span>
              </div>
            </div>
            <div className="k-progress">
              <div className="k-progress__fill" style={{ width: `${media.progress}%` }} />
            </div>
          </>
        )}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {variants.map((v) => (
            <span className={v.selected === true ? 'k-mini k-mini--on' : 'k-mini'} key={v.label}>
              {v.label}
            </span>
          ))}
          <span className="k-mini k-mini--add">{k.add}</span>
        </div>
        {lines.map((l) => (
          <div className="k-node__line" key={l.text} style={l.tone === 'success' ? { color: 'var(--success-text)' } : undefined}>
            {l.icon !== null && <Icon name={l.icon} size={13} />}
            {l.text}
          </div>
        ))}
      </div>
    </NodeFrame>
  );
}
