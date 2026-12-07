// Film settings node (DL-132, A-U12-4): a summary text and one kit button per film-level setting, in DL-132 order.
// No ports. Width 300 (the Idea node's). At LOD only the header draws (C7).
import type { CSSProperties, ReactNode } from 'react';
import { Icon } from '../../shell/icons';
import { Button } from '../../ui/kit';
import { NodeFrame, type NodeViewProps } from './NodeFrame';

export interface FilmSettingsViewProps extends NodeViewProps {
  /** "Brief: Set" / "Brief: Empty". */
  brief: string;
  /** The effective profile label; null until the preferences are fetched. */
  preferences: string | null;
  /** "Style: Locked v2". */
  style: string;
  /** "Credits: 3 entries". */
  credits: string;
  /** "Review: Not run". */
  review: string;
  guide: { label: string; writing: boolean };
  /** "Context: rev 2". */
  context: string;
  lessons: { total: number; proposed: number };
  /** "Claude Code · Opus · medium · Warm · 3 turns" (DL-134, DL-135); null until the brain is fetched. */
  brain?: string | null;
  onEditBrief?(): void;
  onPreferences?(): void;
  onStyle?(): void;
  onCredits?(): void;
  onDirectorReview?(): void;
  onGuide?(): void;
  onFilmContext?(): void;
  onLessons?(): void;
  onBrain?(): void;
}

const WIDTH = { '--node-width': '300px' } as CSSProperties;
const BODY: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 'var(--spacing-2)', padding: 'var(--spacing-4)' };
const ROW: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--spacing-2)' };

function Row({ text, testId, spin, name, onPress }: { text: ReactNode; testId?: string; spin?: boolean; name: string; onPress?: () => void }) {
  return (
    <div style={ROW}>
      <span className="k-node__sub" data-testid={testId}>
        {spin === true ? <Icon name="loader" size={12} className="k-spin" /> : null} {text}
      </span>
      <Button size="sm" onPress={onPress}>
        {name}
      </Button>
    </div>
  );
}

export function FilmSettingsNodeView(p: FilmSettingsViewProps) {
  const { brief, preferences, style, credits, review, guide, context, lessons, onEditBrief, onPreferences, onStyle, onCredits, onDirectorReview, onGuide, onFilmContext, onLessons, brain, onBrain, ...view } = p;
  return (
    <div style={WIDTH}>
      <NodeFrame {...view} kind="film-settings" ports={{}} icon="settings" title="Film settings">
        <div style={BODY}>
          <Row text={brief} name="Edit brief" onPress={onEditBrief} />
          <Row text={preferences ?? '…'} name="Preferences" onPress={onPreferences} />
          <Row text={style} testId="film-settings-style-state" name="Style" onPress={onStyle} />
          <Row text={credits} name="Credits" onPress={onCredits} />
          <Row text={review} name="Director review" onPress={onDirectorReview} />
          <Row text={guide.label} testId="film-settings-guide-state" spin={guide.writing} name="Guide" onPress={onGuide} />
          <Row text={context} name="Film context" onPress={onFilmContext} />
          <Row text={`Lessons: ${lessons.total}`} name={lessons.proposed > 0 ? `Lessons (${lessons.proposed})` : 'Lessons'} onPress={onLessons} />
          <Row text={brain ?? '…'} testId="film-settings-brain" name="Brain" onPress={onBrain} />
        </div>
      </NodeFrame>
    </div>
  );
}
