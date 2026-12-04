// Film node (canvas-nodes.md): one k-frow per scene with a k-fstrip of 52 × 30 thumbnails of the selected take
// of every shot, in shot order. Footer: Export clips, Export timeline. The header glyph (paperclip) has no
// SCREEN-MAP key, so none is drawn.
import { Icon } from '../../shell/icons';
import type { BadgeSpec } from './Badge';
import { NodeFrame, type NodeViewProps } from './NodeFrame';

export type FilmThumb =
  /** Selected take; `color` is the placeholder colour until a real thumbnail exists (fixture data); `src` is the poster of a live take. */
  | { type: 'clip'; n: number; color?: string; src?: string }
  /** Take still being generated. */
  | { type: 'pending' }
  /** "+3". */
  | { type: 'more'; label: string }
  /** Scene without clips yet: one dashed full-width gap. */
  | { type: 'gap' };

export interface FilmRowSpec {
  id: string;
  no: string;
  title: string;
  /** "8 clips · 1:32". */
  meta: string;
  thumbs: readonly FilmThumb[];
}

export interface FilmNodeViewProps extends NodeViewProps {
  /** "10 of 112 clips · 1:54". */
  sub: string;
  badge: BadgeSpec;
  rows: readonly FilmRowSpec[];
  /** "S04 to S64 · 61 scenes". */
  more?: string;
  onExportClips?(): void;
  onExportTimeline?(): void;
  /** S17-T05 (A-100): the live Film node's "Edit brief"; absent in the static fixtures, which draw the reference footer only. */
  onEditBrief?(): void;
  /** V3-T11: opens the Preferences dialog; shown next to Edit brief. */
  onPreferences?(): void;
  /** V12-T11: opens the Credits dialog; a Credits button after Style. Absent: no button. */
  onCredits?(): void;
  /** V12-T12: opens the Director review dialog; a button after Credits. Absent: no button. */
  onDirectorReview?(): void;
  /** V3-T12: the style lock state line ("Style: Locked v2" / "Style: Not locked") and its Style button. */
  style?: { label: string; onOpen(): void };
  /** S18-T06 (A-103): the live Film node's guide state line ("Guide: Basic" / "Writing…" / "Ready") and its Guide button; absent in the static fixtures. */
  guide?: { label: string; writing: boolean; onOpen(): void; onOpenContext?(): void };
  /** S21-T07 (A-114): the live Film node's "Lessons" button with the proposed count; absent in the static fixtures. */
  lessons?: { proposed: number; onOpen(): void };
}

function Thumb({ t }: { t: FilmThumb }) {
  switch (t.type) {
    case 'clip':
      return (
        <div className="k-thumb" style={t.src !== undefined ? { backgroundImage: `url("${t.src}")`, backgroundSize: 'cover' } : { background: t.color }}>
          <span>{t.n}</span>
        </div>
      );
    case 'pending':
      return (
        <div className="k-thumb">
          <Icon name="loader" size={14} />
        </div>
      );
    case 'more':
      return <div className="k-thumb k-thumb--more">{t.label}</div>;
    case 'gap':
      return <div className="k-thumb k-thumb--gap" style={{ width: '100%' }} />;
  }
}

export function FilmNodeView({ sub, badge, rows, more, onExportClips, onExportTimeline, onEditBrief, onPreferences, onCredits, onDirectorReview, style, guide, lessons, ...view }: FilmNodeViewProps) {
  return (
    <NodeFrame {...view} kind="film" ports={{ in: true, out: true }} icon={null} title="Film" sub={sub} badge={badge}>
      <div>
        {rows.map((r) => (
          <div className="k-frow" key={r.id}>
            <div className="k-frow__head">
              <span className="k-srow__no">{r.no}</span>
              {r.title}
              <span className="k-node__sub" style={{ marginLeft: 'auto' }}>
                {r.meta}
              </span>
            </div>
            <div className="k-fstrip">
              {r.thumbs.map((t, i) => (
                <Thumb t={t} key={i} />
              ))}
            </div>
          </div>
        ))}
        {more !== undefined && (
          <div className="k-frow caption" style={{ padding: '8px 14px', color: 'var(--text-muted)' }}>
            {more}
          </div>
        )}
      </div>
      <div className="k-frow" style={{ borderBottom: 0, padding: '8px 14px' }}>
        <span className="k-node__line">
          <Icon name="info" size={12} /> Order: scene, then shot. Selected takes only.
        </span>
      </div>
      {onEditBrief === undefined ? null : (
        <div className="k-node__foot">
          <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onEditBrief}>
            Edit brief
          </button>
          {onPreferences === undefined ? null : (
            <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onPreferences}>
              Preferences
            </button>
          )}
          {style === undefined ? null : (
            <>
              <span className="k-node__sub" data-testid="film-style-state">
                {style.label}
              </span>
              <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={style.onOpen}>
                Style
              </button>
              {onCredits === undefined ? null : (
                <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onCredits}>
                  Credits
                </button>
              )}
              {onDirectorReview === undefined ? null : (
                <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onDirectorReview}>
                  Director review
                </button>
              )}
            </>
          )}
          {guide === undefined ? null : (
            <>
              <span className="k-node__sub" data-testid="film-guide-state">
                {guide.writing ? <Icon name="loader" size={12} className="k-spin" /> : null} {guide.label}
              </span>
              <span className="k-spacer" />
              <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={guide.onOpen}>
                Guide
              </button>
              {guide.onOpenContext === undefined ? null : (
                <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={guide.onOpenContext}>
                  Film context
                </button>
              )}
            </>
          )}
          {lessons === undefined ? null : (
            <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={lessons.onOpen}>
              {lessons.proposed > 0 ? `Lessons (${lessons.proposed})` : 'Lessons'}
            </button>
          )}
        </div>
      )}
      <div className="k-node__foot">
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onExportClips}>
          <Icon name="download" size={15} />
          Export clips
        </button>
        <span className="k-spacer" />
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onExportTimeline}>
          <Icon name="download" size={15} />
          Export timeline
        </button>
      </div>
    </NodeFrame>
  );
}
