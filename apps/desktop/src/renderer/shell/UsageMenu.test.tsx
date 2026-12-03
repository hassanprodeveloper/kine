import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UsageMenu } from './UsageMenu';

const NOW = 1_700_000_000_000 + 3 * 60_000;
const usage = {
  backend: 'claude-cli',
  observedAt: 1_700_000_000_000,
  windows: [
    { id: 'session' as const, usedPercent: 41.6, resetsAt: NOW + (2 * 60 + 14) * 60_000, status: 'allowed' as const },
    { id: 'weekly' as const, usedPercent: 100, resetsAt: NOW + (3 * 24 + 4) * 3_600_000, status: 'rejected' as const },
  ],
};
const html = (u: typeof usage | null, refreshing = false): string => renderToStaticMarkup(<UsageMenu usage={u} now={NOW} refreshing={refreshing} onRefresh={() => undefined} />);

describe('UsageMenu (DL-81)', () => {
  it('draws the wide menu, head, age, both rows and bars', () => {
    const h = html(usage);
    expect(h).toContain('class="k-menu k-menu--wide"');
    expect(h).toContain('Claude Code usage');
    expect(h).toContain('Updated 3 min ago');
    expect(h).toContain('5-hour session');
    expect(h).toContain('resets in 2h 14m');
    expect(h).toContain('Weekly');
    expect(h).toContain('resets in 3d 4h');
    expect(h).toContain('width:42%');
    expect(h).toContain('width:100%');
    expect(h).toContain('background:var(--danger)');
    expect(h).not.toContain('k-spin');
  });
  it('shows the loader while refreshing', () => {
    expect(html(usage, true)).toContain('k-spin');
  });
  it('says so with no reading and still offers Refresh', () => {
    const h = html(null);
    expect(h).toContain('No usage yet. It appears after Claude Code&#x27;s next run.');
    expect(h).toContain('Refresh');
  });
});
