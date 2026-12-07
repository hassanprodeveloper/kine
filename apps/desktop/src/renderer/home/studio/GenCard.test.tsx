import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { GenCard } from './GenCard';
import type { GenItem, GenState } from './types';

// The click tests call GenCard as a plain function (no DOM), so the hover hook is stubbed.
vi.mock('./useHoverPlayer', () => ({ useHoverPlayer: () => ({ playing: false, onEnter: () => undefined, onLeave: () => undefined }) }));

const item = (state: GenState, extra: Partial<GenItem> = {}): GenItem => ({ id: 't1', state, type: 'video', prompt: 'A prompt', meta: 'Seedance 2.5 · 10 s', time: '1 min ago', ...extra });
const html = (i: GenItem): string => renderToStaticMarkup(<GenCard item={i} onRetry={vi.fn()} />);

describe('GenCard states (H8)', () => {
  const badges: [GenState, string][] = [
    ['refining', 'Refining prompt'],
    ['submitting', 'Submitting'],
    ['waiting', 'Waiting'],
    ['generating', 'Generating'],
    ['downloading', 'Downloading'],
    ['ready', 'Ready'],
    ['failed', 'Failed'],
    ['paused', 'Paused'],
    ['unknown', 'Unknown'],
  ];
  it.each(badges)('%s shows the badge %s', (state, label) => {
    expect(html(item(state, { poster: 'red', duration: '10 s' }))).toContain(label);
  });
  it('only ready cards carry the star (H11)', () => {
    for (const [state] of badges) expect(html(item(state, { poster: 'red' })).includes('aria-label="Favorite"')).toBe(state === 'ready');
  });
  it('failed has the red border, the reason and Retry (H13)', () => {
    const h = html(item('failed', { reason: 'Content filter rejected the prompt.' }));
    expect(h).toContain('k-gen--failed');
    expect(h).toContain('Content filter rejected the prompt.');
    expect(h).toContain('Retry');
  });
  it('failed with an empty reason shows the fallback line, never a bare icon (U3-T11)', () => {
    for (const reason of ['', '  ', undefined]) {
      const h = html(item('failed', reason === undefined ? {} : { reason }));
      expect(h).toContain('Generation failed. Try again.');
      expect(h).toContain('Retry');
    }
    expect(html(item('failed', { reason: 'Quota hit.' }))).not.toContain('Generation failed. Try again.');
  });
  it('unknown says Submit not confirmed with Retry (H14), not a failed border', () => {
    const h = html(item('unknown'));
    expect(h).toContain('Submit not confirmed.');
    expect(h).toContain('Retry');
    expect(h).not.toContain('k-gen--failed');
  });
  it('paused reads as a pause with no Retry (H15)', () => {
    const h = html(item('paused'));
    expect(h).toContain('Offline. Resumes when you reconnect.');
    expect(h).not.toContain('Retry');
  });
});

type El = { type?: unknown; props?: { children?: unknown; onPress?: () => void; isDisabled?: boolean } };
function findButtons(node: unknown, out: El[] = []): El[] {
  if (node === null || typeof node !== 'object') return out;
  if (Array.isArray(node)) return node.forEach((n) => findButtons(n, out)), out;
  const el = node as El;
  if (typeof el.props?.onPress === 'function') out.push(el);
  findButtons(el.props?.children, out);
  return out;
}

describe('GenCard Retry (V17-T14)', () => {
  it('Retry on a failed card sends one onRetry with the take id; busy disables it', () => {
    const onRetry = vi.fn();
    const btn = findButtons(GenCard({ item: item('failed', { reason: 'x' }), onRetry }))[0]!;
    btn.props?.onPress?.();
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledWith('t1');
    expect(findButtons(GenCard({ item: item('failed', { reason: 'x' }), onRetry, busy: true }))[0]!.props?.isDisabled).toBe(true);
  });
  it('an unknown card shows a refusal on its alert line', () => {
    const h = html(item('unknown', { reason: 'Provider says no.' }));
    expect(h).toContain('role="alert"');
    expect(h).toContain('Provider says no.');
  });
});

describe('GenCard video thumb pill (U3-T08)', () => {
  it('shows the duration pill when there is a duration and none when empty', () => {
    expect(html(item('ready', { poster: 'red', duration: '10 s' }))).toContain('k-pill k-pill--l">10 s');
    expect(html(item('ready', { poster: 'red' }))).not.toContain('k-pill');
    expect(html(item('ready', { poster: 'red', duration: '' }))).not.toContain('k-pill');
  });
});
