import { describe, expect, it } from 'vitest';
import { pickBanner, type BannerSpec } from './Banner';
import { liveStatusItems, offlineBanner } from './live-status';
import { projectMeta } from './Sidebar';

describe('status bar items (StatusBar.md)', () => {
  it('shows Claude Code and each saved provider key with its health', () => {
    expect(
      liveStatusItems({
        llm: { backend: 'claude-cli', installed: true, auth: 'signed_in' },
        providers: [
          { provider: 'byteplus', kind: 'api_key', last4: '1234', status: 'valid', testedAt: 1 },
          { provider: 'byteplus', kind: 'access_key', last4: '9999', status: 'valid', testedAt: 1 },
        ],
      }),
    ).toEqual([
      { label: 'Claude Code', tone: 'success' },
      { label: 'BytePlus', tone: 'success' },
    ]);
  });

  it('warns when the CLI is signed out or a key is not valid; shows nothing before the snapshot', () => {
    expect(
      liveStatusItems({
        llm: { backend: 'claude-cli', installed: true, auth: 'signed_out' },
        providers: [{ provider: 'byteplus', kind: 'api_key', last4: '1234', status: 'invalid', testedAt: 1 }],
      }).map((i) => i.tone),
    ).toEqual(['warning', 'warning']);
    expect(liveStatusItems({ llm: null, providers: [] })).toEqual([]);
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
