import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FilmSettingsNodeView, type FilmSettingsViewProps } from '../canvas/design/FilmSettingsNodeView';

const base: FilmSettingsViewProps = {
  brief: 'Brief: Set',
  preferences: 'Short film',
  style: 'Style: Locked v2',
  credits: 'Credits: 3 entries',
  review: 'Review: 2 fixes',
  guide: { label: 'Guide: Ready', writing: false },
  context: 'Context: rev 2',
  lessons: { total: 5, proposed: 2 },
};
const empty: FilmSettingsViewProps = {
  brief: 'Brief: Empty', preferences: null, style: 'Style: Not locked', credits: 'Credits: None', review: 'Review: Not run',
  guide: { label: 'Guide: Writing…', writing: true }, context: 'Context: None', lessons: { total: 0, proposed: 0 },
};
const buttons = (h: string): string[] => [...h.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, ''));

describe('FilmSettingsNodeView', () => {
  it('draws the eight buttons in DL-132 order, Lessons with the proposed count', () => {
    expect(buttons(renderToStaticMarkup(<FilmSettingsNodeView {...base} />))).toEqual(['Edit brief', 'Preferences', 'Style', 'Credits', 'Director review', 'Guide', 'Film context', 'Lessons (2)']);
  });
  it('shows the summaries for set state', () => {
    const h = renderToStaticMarkup(<FilmSettingsNodeView {...base} />);
    for (const t of ['Brief: Set', 'Short film', 'Style: Locked v2', 'Credits: 3 entries', 'Review: 2 fixes', 'Guide: Ready', 'Context: rev 2', 'Lessons: 5']) expect(h).toContain(t);
    expect(h).toContain('data-testid="film-settings-style-state"');
    expect(h).toContain('data-testid="film-settings-guide-state"');
  });
  it('shows the summaries for empty state, with the spinner while the guide is writing', () => {
    const h = renderToStaticMarkup(<FilmSettingsNodeView {...empty} />);
    for (const t of ['Brief: Empty', 'Style: Not locked', 'Credits: None', 'Review: Not run', 'Guide: Writing…', 'Context: None', 'Lessons: 0']) expect(h).toContain(t);
    expect(h).toContain('k-spin');
    expect(buttons(h)[7]).toBe('Lessons');
  });
  it('has no handles', () => {
    expect(renderToStaticMarkup(<FilmSettingsNodeView {...base} />)).not.toContain('k-handle');
  });
  it('draws only the header at low detail', () => {
    const h = renderToStaticMarkup(<FilmSettingsNodeView {...base} lod />);
    expect(h).toContain('Film settings');
    expect(h).not.toContain('<button');
  });
});
