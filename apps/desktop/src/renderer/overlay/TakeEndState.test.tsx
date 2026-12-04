// V8-T12 (CT-10): the End state section with a stubbed bridge; the view renders to static markup, presses are the exported functions.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TakeEndState } from '@kine/schema';
import { hasReviewSection } from './Overlay';
import { clearEndState, draftOf, endStateErrorText, inputOf, loadEndState, saveEndState, TakeEndStateView, textToProps, writeEndState, type TakeEndStateViewProps } from './TakeEndState';

const T = '01HZZZZZZZZZZZZZZZZZZZZZZZ';
const stream = 'project:p1' as const;
const stored: TakeEndState = { pose: 'Seated', position: 'By the window', light: 'Dusk', props: ['Cup', 'Letter'], source: 'claude' };

function bridge(opts: { endState?: TakeEndState | null; reject?: string } = {}) {
  const commands: { type: string; payload: unknown }[] = [];
  const kine = {
    command: vi.fn((type: string, payload: unknown) => {
      commands.push({ type, payload });
      return opts.reject !== undefined ? Promise.reject(new Error(opts.reject)) : Promise.resolve({});
    }),
    query: vi.fn(() => Promise.resolve({ endState: opts.endState ?? null })),
  };
  return { kine: kine as never, commands };
}
const base: TakeEndStateViewProps = { endState: null, busy: null, error: null, editing: false, draft: draftOf(null), onDraft: () => undefined, onWrite: () => undefined, onEdit: () => undefined, onSave: () => undefined, onCancel: () => undefined, onClear: () => undefined };
const html = (over: Partial<TakeEndStateViewProps>): string => renderToStaticMarkup(<TakeEndStateView {...base} {...over} />);

describe('take end state section', () => {
  it('no end state shows the empty text and both buttons', async () => {
    const { kine, commands } = bridge();
    expect(await loadEndState(kine, stream, T)).toBeNull();
    expect(commands).toEqual([]);
    const out = html({});
    expect(out).toContain('No end state yet.');
    expect(out).toContain('Write with Claude');
    expect(out).toContain('Set by hand');
  });

  it('a stored end state shows four values and who wrote it', () => {
    const out = html({ endState: stored });
    for (const s of ['Pose: Seated', 'Position: By the window', 'Light: Dusk', 'Props: Cup, Letter', 'By Claude']) expect(out).toContain(s);
    expect(html({ endState: { ...stored, source: 'user' } })).toContain('By you');
  });

  it('edit shows four fields; Save sends setEndState with props one per line, at most 10', async () => {
    const out = html({ endState: stored, editing: true, draft: draftOf(stored) });
    for (const l of ['Pose', 'Position', 'Light', 'Props (one per line']) expect(out).toContain(l);
    expect(textToProps(Array.from({ length: 12 }, (_, i) => `p${i}`).join('\n'))).toHaveLength(10);
    const { kine, commands } = bridge();
    await saveEndState(kine, stream, T, inputOf({ pose: ' A ', position: 'B', light: 'C', props: 'x\n\ny' }));
    expect(commands).toEqual([{ type: 'take.setEndState', payload: { takeId: T, endState: { pose: 'A', position: 'B', light: 'C', props: ['x', 'y'] } } }]);
  });

  it('Clear sends endState null; Write sends take.writeEndState and shows running', async () => {
    const { kine, commands } = bridge();
    await clearEndState(kine, stream, T);
    await writeEndState(kine, stream, T);
    expect(commands).toEqual([
      { type: 'take.setEndState', payload: { takeId: T, endState: null } },
      { type: 'take.writeEndState', payload: { takeId: T } },
    ]);
    expect(html({ busy: 'write' })).toContain('Writing…');
  });

  it('a no_last_frame refusal reads as plain text', async () => {
    const { kine } = bridge({ reject: 'no_last_frame: asset missing' });
    const err = await writeEndState(kine, stream, T).catch((e: unknown) => e);
    expect(endStateErrorText(err)).toBe('The last frame is not ready yet.');
    expect(html({ error: endStateErrorText(err) })).toContain('The last frame is not ready yet.');
  });

  it('an image take gets no section (same gate as Review)', () => {
    expect(hasReviewSection({ media: { kind: 'image' }, take: { status: 'ready' } } as never)).toBe(false);
  });
});
