import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { QueryMap } from '@kine/schema';
type ShotPromptPreviewResult = QueryMap['shot.promptPreview']['result'];
import { clearOverrideFlow, hasShotSpec, NO_TAKE_YET, PromptEmptyView, ShotPromptView, shotPromptKey, WritePromptView, writePromptFlow } from './ShotPromptLive';

const base: ShotPromptPreviewResult = {
  source: 'formatted',
  prompt: 'A wide shot of a harbour',
  formatted: 'A wide shot of a harbour',
  negative: null,
  truncatedFields: [],
  chars: 24,
  maxChars: 500,
  modelId: 'm',
  lint: [
    { code: 'vague_word', severity: 'warn', message: 'Vague word: nice', match: 'nice' },
    { code: 'too_long', severity: 'error', message: 'Over the limit', match: null },
  ],
};

describe('ShotPromptLive (V7-T06, SG-09)', () => {
  it('a formatted preview shows the text, count and two lint issues with their classes', () => {
    const html = renderToStaticMarkup(<ShotPromptView preview={base} error={null} />);
    for (const w of ['Next prompt', 'A wide shot of a harbour', '24 / 500 characters', 'k-badge--warning', 'Check', 'Vague word: nice', 'react-aria-FormMessage', 'Over the limit']) expect(html).toContain(w);
    expect(html.match(/data-scene="lint-issue"/g)).toHaveLength(2);
    expect(html).not.toContain('Edited');
    expect(html).not.toContain('Use formatted prompt');
  });
  it('no lint issues render nothing for lint', () => {
    expect(renderToStaticMarkup(<ShotPromptView preview={{ ...base, lint: [] }} error={null} />)).not.toContain('lint-issue');
  });
  it('an override shows Edited and the button; the button sends exactly {shotId, clearOverride: true} and refetches', async () => {
    const html = renderToStaticMarkup(<ShotPromptView preview={{ ...base, source: 'override' }} error={null} />);
    expect(html).toContain('Edited');
    expect(html).toContain('Use formatted prompt');
    const send = vi.fn().mockResolvedValue({});
    const done = vi.fn();
    expect(await clearOverrideFlow('sh', send, done)).toEqual({ ok: true });
    expect(send).toHaveBeenCalledWith('shot.update', { shotId: 'sh', clearOverride: true });
    expect(done).toHaveBeenCalledOnce();
  });
  it('a failed command shows its message and does not refetch', async () => {
    const done = vi.fn();
    const r = await clearOverrideFlow('sh', vi.fn().mockRejectedValue(new Error('nope')), done);
    expect(r).toEqual({ error: 'nope' });
    expect(done).not.toHaveBeenCalled();
  });
  it('a query error shows its message as field error text', () => {
    const html = renderToStaticMarkup(<ShotPromptView preview={null} error="shot not found" />);
    expect(html).toContain('react-aria-FormMessage');
    expect(html).toContain('shot not found');
  });
  it('the refetch key changes with the prompt fields only', () => {
    const a = { spec: '{"a":1}', duration_sec: 5, prompt_override: null, model_id: 'm', updated_at: 1 };
    expect(shotPromptKey({ ...a, updated_at: 2 })).toBe(shotPromptKey(a));
    expect(shotPromptKey({ ...a, prompt_override: 'x' })).not.toBe(shotPromptKey(a));
    expect(shotPromptKey({ ...a, duration_sec: 6 })).not.toBe(shotPromptKey(a));
  });
  it('a non-shot card shows no section, and a store change refetches once', () => {
    expect(renderToStaticMarkup(<ShotPromptView preview={null} error={null} />)).toBe('');
    expect(shotPromptKey(undefined)).toBe('');
    const a = { spec: '{"a":1}', duration_sec: 5, prompt_override: null, model_id: 'm' };
    const keys = [a, { ...a, updated_at: 2 }, { ...a, updated_at: 3 }, { ...a, duration_sec: 6 }].map(shotPromptKey);
    // The effect depends on the key: one refetch per distinct value, none for an unrelated field.
    expect(new Set(keys).size).toBe(2);
  });
});

describe('Write prompt (SA1-T02, DL-131 (1))', () => {
  it('a spec is text in subjectAction; {} and an empty action are none', () => {
    expect(hasShotSpec({})).toBe(false);
    expect(hasShotSpec({ subjectAction: '  ' })).toBe(false);
    expect(hasShotSpec(undefined)).toBe(false);
    expect(hasShotSpec({ subjectAction: 'Ali walks.' })).toBe(true);
  });
  it('no spec: "No prompt yet" and the button; a spec: the No take yet text and no button', () => {
    const button = <WritePromptView busy={false} spinner={false} unavailable={false} error={null} />;
    const none = renderToStaticMarkup(<PromptEmptyView specified={false} write={button} />);
    expect(none).toContain('No prompt yet');
    expect(none).toContain('Write prompt');
    const some = renderToStaticMarkup(<PromptEmptyView specified write={button} />);
    expect(some).toContain(NO_TAKE_YET);
    expect(some).not.toContain('Write prompt');
  });
  it('an empty Next prompt renders the button; a filled one does not', () => {
    const write = <WritePromptView busy={false} spinner={false} unavailable={false} error={null} />;
    expect(renderToStaticMarkup(<ShotPromptView preview={{ ...base, prompt: '', chars: 0, lint: [] }} error={null} write={write} />)).toContain('Write prompt');
    expect(renderToStaticMarkup(<ShotPromptView preview={{ ...base, lint: [] }} error={null} write={write} />)).not.toContain('Write prompt');
  });
  it('busy, unavailable and error states', () => {
    const busy = renderToStaticMarkup(<WritePromptView busy spinner={false} unavailable={false} error={null} />);
    expect(busy).toContain('aria-busy="true"');
    const off = renderToStaticMarkup(<WritePromptView busy={false} spinner={false} unavailable error={null} />);
    expect(off).toContain('Claude unavailable');
    expect(off).toContain('disabled');
    expect(renderToStaticMarkup(<WritePromptView busy={false} spinner={false} unavailable={false} error="boom" />)).toContain('role="alert"');
  });
  it('sends exactly {sceneId, shotIds:[shotId]} and returns the error text on failure', async () => {
    const send = vi.fn().mockResolvedValue({});
    expect(await writePromptFlow('sc', 'sh', send)).toEqual({ ok: true });
    expect(send).toHaveBeenCalledWith('shot.writePrompts', { sceneId: 'sc', shotIds: ['sh'] });
    expect(await writePromptFlow('sc', 'sh', vi.fn().mockRejectedValue(new Error('no claude')))).toEqual({ error: 'no claude' });
  });
});
