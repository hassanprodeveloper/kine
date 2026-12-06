import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TakeDetailResult } from '@kine/schema';
import TakeCompare, { REJECT_REASONS, mirror, playOnly, type SyncPlayer } from './TakeCompare';
import TakeStrip from './TakeStrip';

const d = (id: string, number: number, kind: 'video' | 'image'): TakeDetailResult => ({
  take: { id, cardId: 'c', number, kind: 'draft', modelId: null, provider: null, status: 'ready', createdAt: 1, finishedAt: 2, approvedAt: null },
  request: { prompt: '', durationSec: null, settings: {} },
  media: { assetId: `a${number}`, kind, hasProxy: false },
  usage: null,
  file: null,
  attempts: [],
  lessonsUsed: [],
});
const player = (t = 0, paused = true): SyncPlayer => ({ currentTime: t, paused, play: vi.fn(() => { return undefined; }), pause: vi.fn() });

describe('TakeCompare', () => {
  it('labels both sides and offers Accept and Keep previous; videos are players, images are img', () => {
    const v = renderToStaticMarkup(<TakeCompare projectId="p" next={d('n', 3, 'video')} current={d('o', 2, 'video')} onAccept={() => undefined} onKeep={() => undefined} />);
    expect(v).toContain('v3 (new)');
    expect(v).toContain('v2 (current)');
    expect(v.match(/<video/g)).toHaveLength(2);
    expect(v).not.toMatch(/<video[^>]*\bcontrols\b/);
    expect(v.match(/aria-label="Seek"/g)).toHaveLength(2);
    expect(v).toContain('Accept');
    expect(v).toContain('Keep previous');
    const i = renderToStaticMarkup(<TakeCompare projectId="p" next={d('n', 3, 'image')} current={d('o', 2, 'image')} onAccept={() => undefined} onKeep={() => undefined} />);
    expect(i.match(/<img/g)).toHaveLength(2);
  });
  it('seek, play and pause on one player drive the other', () => {
    const a = player(4);
    const b = player(0);
    mirror('seeked', a, b);
    expect(b.currentTime).toBe(4);
    mirror('play', a, b);
    expect(b.play).toHaveBeenCalled();
    const c = player(4, false);
    mirror('pause', player(4, true), c);
    expect(c.pause).toHaveBeenCalled();
  });
});

describe('TakeStrip restore and compare', () => {
  const takes = [{ id: 'a', number: 1, kind: 'draft' as const }, { id: 'b', number: 2, kind: 'draft' as const }];
  it('offers Restore only on a non-current take, and Compare with the others', () => {
    const on = (selected: string) => renderToStaticMarkup(<TakeStrip takes={takes} selectedId={selected} onSelect={() => undefined} currentId="a" onRestore={() => undefined} onCompare={() => undefined} />);
    expect(on('b')).toContain('Restore');
    expect(on('b')).toContain('Compare with Take 1');
    expect(on('a')).not.toContain('Restore');
  });
  it('voice A/B: with a voice reference both audio sources render and playOnly plays one and stops the other', () => {
    const h = renderToStaticMarkup(<TakeCompare projectId="p" next={d('n', 3, 'video')} current={d('o', 2, 'video')} voiceRefAssetId="vr" onAccept={() => undefined} onKeep={() => undefined} />);
    expect(h).toContain('app-media://p/p/vr?v=original');
    expect(h.match(/<audio/g)).toHaveLength(2);
    expect(renderToStaticMarkup(<TakeCompare projectId="p" next={d('n', 3, 'video')} current={d('o', 2, 'video')} onAccept={() => undefined} onKeep={() => undefined} />)).not.toContain('<audio');
    const a = player(3, false);
    const b = player(2, false);
    playOnly('a', a, b);
    expect(a.play).toHaveBeenCalled();
    expect(a.currentTime).toBe(0);
    expect(b.pause).toHaveBeenCalled();
  });
  it('offers the voice reject reason beside the others', () => {
    expect(REJECT_REASONS.map(([v]) => v)).toEqual(['face', 'action', 'camera', 'lighting', 'voice', 'other']);
    const h = renderToStaticMarkup(<TakeCompare projectId="p" next={d('n', 3, 'video')} current={d('o', 2, 'video')} onReject={() => undefined} onAccept={() => undefined} onKeep={() => undefined} />);
    expect(h).toContain('Reject reason');
    expect(h).toContain('Voice');
    expect(h).toContain('Reject');
  });
});
