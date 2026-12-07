import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Event } from '@kine/schema';
import { applyFrame } from '../store/apply-frame';
import { createKineStore } from '../store';
import { brainRowText } from './BrainDialog';
import { lessonItems, lessonsKeyOf } from './FilmSettingsNode';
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
  brain: 'Claude Code · Opus · medium',
};
const empty: FilmSettingsViewProps = {
  brief: 'Brief: Empty', preferences: null, style: 'Style: Not locked', credits: 'Credits: None', review: 'Review: Not run',
  guide: { label: 'Guide: Writing…', writing: true }, context: 'Context: None', lessons: { total: 0, proposed: 0 }, brain: null,
};
const buttons = (h: string): string[] => [...h.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, ''));

describe('FilmSettingsNodeView', () => {
  it('draws the nine buttons in DL-132 order, Lessons with the proposed count', () => {
    expect(buttons(renderToStaticMarkup(<FilmSettingsNodeView {...base} />))).toEqual(['Edit brief', 'Preferences', 'Style', 'Credits', 'Director review', 'Guide', 'Film context', 'Lessons (2)', 'Brain']);
  });
  it('shows the summaries for set state', () => {
    const h = renderToStaticMarkup(<FilmSettingsNodeView {...base} />);
    for (const t of ['Brief: Set', 'Short film', 'Style: Locked v2', 'Credits: 3 entries', 'Review: 2 fixes', 'Guide: Ready', 'Context: rev 2', 'Lessons: 5', 'Claude Code · Opus · medium']) expect(h).toContain(t);
    expect(h).toContain('data-testid="film-settings-style-state"');
    expect(h).toContain('data-testid="film-settings-guide-state"');
  });
  it('shows the summaries for empty state, with the spinner while the guide is writing', () => {
    const h = renderToStaticMarkup(<FilmSettingsNodeView {...empty} />);
    for (const t of ['Brief: Empty', 'Style: Not locked', 'Credits: None', 'Review: Not run', 'Guide: Writing…', 'Context: None', 'Lessons: 0']) expect(h).toContain(t);
    expect(h).toContain('k-spin');
    expect(buttons(h)[7]).toBe('Lessons');
    expect(buttons(h)[8]).toBe('Brain');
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

describe('Film settings Brain row (FB3-T02b)', () => {
  it('says why when brain.options does not list the film backend', () => {
    const text = brainRowText({ backend: 'gone', model: 'm', effort: 'low' }, { providers: [], default: { backend: 'claude-cli', model: 'opus', effort: 'medium' } }, { state: 'none', estTokens: 0, turns: 0, lastTurnAt: null });
    expect(renderToStaticMarkup(<FilmSettingsNodeView {...base} brain={text} />)).toContain('Not available: film steps are paused');
  });
});

describe('Film settings node lessons (V13-T04)', () => {
  const ev = (seq: number, id: string, data: unknown): Event => ({ seq, ts: 1, type: 'lesson.upserted', entityId: id, data });
  const P = 'project:01JZZZZZZZZZZZZZZZZZZZZZZZ' as const;
  const row = { take_id: null, text: 'Keep it red.', status: 'proposed', category: 'composition', scope_kind: 'film', scope_id: null, model_id: null, card_kind: null, evidence_count: 1, applied_count: 0, regress_count: 0, created_at: 1, updated_at: 1, last_applied_at: null };
  const proposed = (store: ReturnType<typeof createKineStore>) => lessonItems(lessonsKeyOf(store.getState())).filter((l) => l.status === 'proposed').length;

  it('the proposed count follows lesson.upserted frames without a remount', () => {
    const store = createKineStore();
    expect(proposed(store)).toBe(0);
    applyFrame(store, { stream: P, fromSeq: 1, toSeq: 1, events: [ev(1, 'L1', row)] });
    expect(proposed(store)).toBe(1);
    applyFrame(store, { stream: P, fromSeq: 2, toSeq: 2, events: [ev(2, 'L1', { status: 'approved', updated_at: 2 })] });
    expect(proposed(store)).toBe(0);
    expect(lessonItems(lessonsKeyOf(store.getState()))[0]).toMatchObject({ id: 'L1', status: 'approved', scopeKind: 'film', evidenceCount: 1 });
    applyFrame(store, { stream: P, fromSeq: 3, toSeq: 3, events: [ev(3, 'L1', { status: 'retired' })] });
    expect(lessonItems(lessonsKeyOf(store.getState()))[0]!.status).toBe('retired');
  });
});

describe('Film settings node buttons', () => {
  it('Preferences sits after Edit brief, Film context after Guide', () => {
    const h = renderToStaticMarkup(<FilmSettingsNodeView {...base} />);
    expect(h).toMatch(/Edit brief<\/button>.*?<button[^>]*>Preferences<\/button>/);
    expect(h).toMatch(/>Guide<\/button>.*?<button[^>]*>Film context<\/button>/);
  });
  it('draws the style state and a Style button', () => {
    const h = renderToStaticMarkup(<FilmSettingsNodeView {...base} />);
    expect(h).toContain('Style: Locked v2');
    expect(h).toContain('>Style<');
  });
});
