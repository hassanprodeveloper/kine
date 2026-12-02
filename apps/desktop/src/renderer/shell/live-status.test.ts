import { describe, expect, it } from 'vitest';
import { pickBanner, type BannerSpec } from './Banner';
import { freeSpaceLabel, liveStatusItems, offlineBanner, runningLabel, statusRight } from './live-status';
import { projectMeta } from './Sidebar';

describe('status bar items (StatusBar.md, home-a-history.html, providers-list.html)', () => {
  const llm = { backend: 'claude-cli' as const, installed: true, auth: 'signed_in' as const };

  it('shows Claude Code, then each provider: the name alone when the key works', () => {
    expect(liveStatusItems(llm, [{ name: 'BytePlus', state: 'connected' }])).toEqual([
      { label: 'Claude Code', tone: 'success' },
      { label: 'BytePlus', tone: 'success' },
    ]);
  });

  it('says why Claude Code is not ready (signed out, not installed) with a warning dot', () => {
    expect(liveStatusItems({ ...llm, auth: 'signed_out' }, [])).toEqual([{ label: 'Claude Code: signed out', tone: 'warning' }]);
    expect(liveStatusItems({ backend: 'claude-cli', installed: false }, [])).toEqual([{ label: 'Claude Code: not installed', tone: 'warning' }]);
  });

  it('labels configured providers only: a provider with no key gives no item', () => {
    const items = liveStatusItems(llm, [
      { name: 'Kling', state: 'not_connected' },
      { name: 'Kling', state: 'paused' },
      { name: 'MiniMax', state: 'rejected' },
    ]);
    expect(items.slice(1)).toEqual([
      { label: 'Kling: paused', tone: 'warning' },
      { label: 'MiniMax: paused', tone: 'warning' },
    ]);
  });

  it('valid key gives the name; none configured gives Claude Code only', () => {
    expect(liveStatusItems(llm, [{ name: 'BytePlus', state: 'connected' }])).toEqual([{ label: 'Claude Code', tone: 'success' }, { label: 'BytePlus', tone: 'success' }]);
    expect(liveStatusItems(llm, [{ name: 'Kling', state: 'not_connected' }])).toEqual([{ label: 'Claude Code', tone: 'success' }]);
  });

  it('warns when the CLI is signed out; shows no Claude Code item before the snapshot', () => {
    expect(liveStatusItems({ ...llm, auth: 'signed_out' }, [])[0]?.tone).toBe('warning');
    expect(liveStatusItems(null, [])).toEqual([]);
  });

  it('right side: 412 x 10^9 bytes is "412 GB free"; singular, plural and zero generations', () => {
    expect(freeSpaceLabel(412 * 10 ** 9)).toBe('412 GB free');
    expect(runningLabel(1)).toBe('1 generation running');
    expect(runningLabel(2)).toBe('2 generations running');
    expect(runningLabel(0)).toBe('0 generations running');
    expect(statusRight(412 * 10 ** 9, 2)).toEqual(['412 GB free', '2 generations running']);
    expect(statusRight(null, null)).toEqual([]);
  });
});

describe('project row meta (reference/home-a-history.html)', () => {
  it('is a percentage of approved shots, Done when all are approved', () => {
    expect(projectMeta(null)).toBeNull();
    expect(projectMeta({ approved: 0, total: 0 })).toBe('0%');
    expect(projectMeta({ approved: 34, total: 100 })).toBe('34%');
    expect(projectMeta({ approved: 5, total: 5 })).toBe('Done');
  });
});

describe('offline banner (H15, G4)', () => {
  const off = { device: 'offline' as const, targets: {}, paused: 4 };
  it('shows the 09 §3 copy with the paused count while offline or recovering, nothing when online or unknown', () => {
    expect(offlineBanner(off)).toMatchObject({ id: 'offline', tone: 'warning', text: "You're offline. Generations will resume when you're back online. · 4 paused" });
    expect(offlineBanner({ ...off, device: 'recovering', paused: 0 })?.text).toBe("You're offline. Generations will resume when you're back online.");
    expect(offlineBanner({ ...off, device: 'online' })).toBeNull();
    expect(offlineBanner(null)).toBeNull();
  });

  it('G4: one banner at a time; offline beats a provider banner, disk full beats offline', () => {
    const provider: BannerSpec = { id: 'provider', priority: 3, tone: 'warning', icon: 'wifioff', text: 'Kling is unreachable.' };
    const disk: BannerSpec = { id: 'disk', priority: 1, tone: 'danger', icon: 'wifioff', text: 'Disk almost full' };
    expect(pickBanner([provider, offlineBanner(off)])?.id).toBe('offline');
    expect(pickBanner([offlineBanner(off), disk, provider])?.id).toBe('disk');
    expect(pickBanner([provider, offlineBanner({ ...off, device: 'online' })])?.id).toBe('provider');
  });
});
