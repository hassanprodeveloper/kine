// @vitest-environment jsdom
// E2-T02: the slot's status line, the accessible name and selection.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { kineStore } from '../../store';
import { Placeholder, placeholderStatus } from './Placeholder';

afterEach(cleanup);

const card = (id: string, shot: string, o: Record<string, unknown> = {}) => ({ id, shot_id: shot, kind: 'shot_video', deleted_at: null, ...o });
const take = (id: string, cardId: string, status: string, o: Record<string, unknown> = {}) => ({ id, card_id: cardId, status, deleted_at: null, ...o });
const ents = (cards: unknown[], takes: unknown[]) => ({
  cards: Object.fromEntries((cards as { id: string }[]).map((c) => [c.id, c])),
  takes: Object.fromEntries((takes as { id: string }[]).map((t) => [t.id, t])),
}) as never;

describe('placeholderStatus', () => {
  for (const s of ['waiting', 'submitting', 'generating', 'downloading']) {
    it(`${s} reads Generating…`, () => {
      expect(placeholderStatus('sh', ents([card('c', 'sh')], [take('t', 'c', s)]))).toBe('Generating…');
    });
  }
  for (const s of ['ready', 'failed', 'paused']) {
    it(`${s} reads No ready take`, () => {
      expect(placeholderStatus('sh', ents([card('c', 'sh')], [take('t', 'c', s)]))).toBe('No ready take');
    });
  }
  it('no card, a deleted card, a deleted take or another shot reads No ready take', () => {
    expect(placeholderStatus('sh', ents([], []))).toBe('No ready take');
    expect(placeholderStatus('sh', ents([card('c', 'sh', { deleted_at: 3 })], [take('t', 'c', 'generating')]))).toBe('No ready take');
    expect(placeholderStatus('sh', ents([card('c', 'sh')], [take('t', 'c', 'generating', { deleted_at: 3 })]))).toBe('No ready take');
    expect(placeholderStatus('sh', ents([card('c', 'other')], [take('t', 'c', 'generating')]))).toBe('No ready take');
  });
});

describe('Placeholder', () => {
  const element = { type: 'placeholder' as const, id: 'clip-sh', name: 'S001_SH02', startTime: 0, duration: 1, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const, shotId: 'sh', sceneId: 'sc' };
  it('is a selectable button named <name>, <status>, <scene>', () => {
    kineStore.setState({ entities: { ...kineStore.getState().entities, ...(ents([card('c', 'sh')], [take('t', 'c', 'generating')]) as object) } });
    const onSelect = vi.fn();
    render(<Placeholder element={element} left={0} width={100} scene="S01 · Ferry" selected={false} onSelect={onSelect} />);
    const b = screen.getByRole('button', { name: 'S001_SH02, Generating…, S01 · Ferry' });
    expect(b.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(b);
    expect(onSelect).toHaveBeenCalledWith('clip-sh', 'replace');
  });
});
