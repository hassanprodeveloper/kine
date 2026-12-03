import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SceneBibleSchema, type SceneBible } from '@kine/schema';
import { BibleForm, BibleView, bibleFromDraft, draftFromBible, emptyBibleDraft, saveBibleFlow, togglePresent, writeBibleFlow } from './BibleTab';

const bible: SceneBible = { place: 'Open water', time: 'Night', weather: 'Fog', light: 'Moonlight', present: [{ subjectId: 'c1', name: 'Ali' }], carriesOver: ['Wet coat'] };
const chars = [{ subjectId: 'c1', name: 'Ali' }, { subjectId: 'c2', name: 'Mara' }];

describe('Bible tab (SB-07)', () => {
  it('Write with Claude sends scene.writeBible {sceneId} and returns the bible', async () => {
    const send = vi.fn().mockResolvedValue({ sceneId: 's1', bible });
    expect(await writeBibleFlow('s1', send)).toEqual({ bible });
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith('scene.writeBible', { sceneId: 's1' });
  });

  it('an invalid_request shows its message', async () => {
    const send = vi.fn().mockRejectedValue(Object.assign(new Error('Scene has no text.'), { code: 'invalid_request' }));
    expect(await writeBibleFlow('s1', send)).toEqual({ error: 'Scene has no text.' });
    const set = vi.fn().mockRejectedValue(new Error('Not linked.'));
    expect(await saveBibleFlow('s1', draftFromBible(bible), set, vi.fn())).toEqual({ error: 'Not linked.' });
  });

  it('Save sends only a schema-valid bible, then refetches', async () => {
    const send = vi.fn().mockResolvedValue({ sceneId: 's1' });
    const done = vi.fn();
    const d = { ...draftFromBible(bible), carriesOver: ['Wet coat', '  '] };
    const r = await saveBibleFlow('s1', d, send, done);
    expect(r).toEqual({ bible });
    expect(SceneBibleSchema.safeParse(send.mock.calls[0]?.[1].bible).success).toBe(true);
    expect(done).toHaveBeenCalledOnce();
    const bad = await saveBibleFlow('s1', emptyBibleDraft(), send, done);
    expect('error' in bad).toBe(true);
    expect(send).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledOnce();
  });

  it('Present toggles scene characters', () => {
    expect(togglePresent([], chars[1]!)).toEqual([{ subjectId: 'c2', name: 'Mara' }]);
    expect(togglePresent(bible.present, chars[0]!)).toEqual([]);
    expect('bible' in bibleFromDraft(draftFromBible(bible))).toBe(true);
  });

  it('draws the fields, the form and its error', () => {
    const view = renderToStaticMarkup(<BibleView bible={bible} />);
    for (const t of ['Place', 'Time', 'Weather', 'Light', 'Present', 'Carries over', 'Open water', 'Wet coat']) expect(view).toContain(t);
    const form = renderToStaticMarkup(<BibleForm draft={draftFromBible(bible)} characters={chars} error="Scene has no text." busy={false} onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} />);
    expect(form).toContain('k-field--error');
    expect(form).toContain('Scene has no text.');
    expect(form).toContain('Mara');
    expect(form).toContain('Save');
    expect(form).toContain('Cancel');
  });
});
