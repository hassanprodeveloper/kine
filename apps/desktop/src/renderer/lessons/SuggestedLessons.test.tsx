import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SuggestedLessons, type LessonItem } from './SuggestedLessons';

const lesson = (over: Partial<LessonItem> = {}): LessonItem => ({
  id: 'l1', text: 'Keep the jacket red.', status: 'proposed', category: 'character_inconsistency', scopeKind: 'film', scopeId: null, modelId: null, cardKind: null,
  evidenceCount: 2, appliedCount: 0, regressCount: 0, createdAt: 1, updatedAt: 1, lastAppliedAt: null, ...over,
});

describe('SuggestedLessons', () => {
  it('lists each proposed lesson with Approve, Edit and Dismiss and its evidence', () => {
    const html = renderToStaticMarkup(<SuggestedLessons lessons={[lesson()]} onChanged={() => undefined} />);
    expect(html).toContain('Keep the jacket red.');
    for (const b of ['Approve', 'Edit', 'Dismiss']) expect(html).toContain(`>${b}</button>`);
    expect(html).toContain('Seen in 2 takes');
  });
  it('renders nothing without lessons', () => {
    expect(renderToStaticMarkup(<SuggestedLessons lessons={[]} onChanged={() => undefined} />)).toBe('');
  });
});
