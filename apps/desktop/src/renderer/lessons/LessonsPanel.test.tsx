import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LessonsPanelBody, canPromote, lastUsedLabel, scopeLabel } from './LessonsPanel';
import type { LessonItem } from './SuggestedLessons';

const lesson = (over: Partial<LessonItem>): LessonItem => ({
  id: 'l', text: 'Text.', status: 'approved', category: 'composition', scopeKind: 'film', scopeId: null, modelId: null, cardKind: null,
  evidenceCount: 1, appliedCount: 0, regressCount: 0, createdAt: 1, updatedAt: 1, lastAppliedAt: null, ...over,
});

describe('LessonsPanel', () => {
  it('labels scopes and last use', () => {
    expect(scopeLabel(lesson({}))).toBe('Whole film');
    expect(scopeLabel(lesson({ scopeKind: 'look', scopeId: 'noir' }))).toBe('Look: noir');
    expect(lastUsedLabel(null)).toBe('Not used yet');
  });
  it('shows approved and retired lessons with a switch, and the suggested ones above', () => {
    const html = renderToStaticMarkup(
      <LessonsPanelBody lessons={[lesson({ id: 'a', text: 'Approved one.' }), lesson({ id: 'r', text: 'Retired one.', status: 'retired' }), lesson({ id: 'p', text: 'Proposed one.', status: 'proposed' })]} onChanged={() => undefined} onClose={() => undefined} />,
    );
    expect(html).toContain('Suggested lessons');
    expect(html).toContain('Approved one.');
    expect(html).toContain('Retired one.');
    expect(html.match(/role="switch"/g)).toHaveLength(2);
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('Retired');
  });
  it('shows Promote only on approved model-scoped lessons', () => {
    expect(canPromote(lesson({ scopeKind: 'model', modelId: 'm1' }))).toBe(true);
    expect(canPromote(lesson({ scopeKind: 'model', modelId: 'm1', status: 'proposed' }))).toBe(false);
    expect(canPromote(lesson({ scopeKind: 'model', modelId: 'm1', status: 'retired' }))).toBe(false);
    expect(canPromote(lesson({ scopeKind: 'film' }))).toBe(false);
    const html = renderToStaticMarkup(
      <LessonsPanelBody lessons={[lesson({ id: 'm', text: 'Model one.', scopeKind: 'model', modelId: 'm1' }), lesson({ id: 'f', text: 'Film one.' })]} onChanged={() => undefined} onClose={() => undefined} />,
    );
    expect(html.match(/Promote/g)).toHaveLength(1);
  });
  it('shows the per-film opt-in switch', () => {
    const html = renderToStaticMarkup(<LessonsPanelBody lessons={[]} useAppLessons onUseAppLessons={() => undefined} onChanged={() => undefined} onClose={() => undefined} />);
    expect(html).toContain('Use lessons from other films');
    expect(html).toContain('aria-checked="true"');
  });
});
