// P0-T01: role and accessible-name checks of the ui-kit-spike fixture. The package has no DOM test environment,
// so the fixture is rendered to static markup and the roles are read from it; Tab order is document order of tabbable elements.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import UiKitSpike from './UiKitSpike';

// jsdom-free stand-in for `document.documentElement` used by the fixture's theme toggle
(globalThis as { document?: unknown }).document = {
  documentElement: { getAttribute: () => 'dark', setAttribute: () => undefined },
};

const html = renderToStaticMarkup(<UiKitSpike />);
const tags = (re: RegExp): string[] => [...html.matchAll(re)].map((m) => m[0]);

describe('ui-kit-spike roles', () => {
  it('exposes named buttons', () => {
    for (const name of ['Primary', 'Secondary', 'Quiet', 'Open dialog', 'Generate', 'Play', 'Mute', 'Fullscreen']) {
      expect(html).toMatch(new RegExp(`<button[^>]*>(<[^>]+>)*[^<]*${name}|<button[^>]*aria-label="${name}"`));
    }
    expect(html).toContain('aria-label="Back one frame"');
    expect(html).toContain('aria-label="Forward one frame"');
  });
  it('exposes sliders, tabs, a progress bar and a checkbox', () => {
    expect(tags(/<input[^>]*type="range"[^>]*>/g).length).toBeGreaterThanOrEqual(2);
    expect(tags(/role="tab"/g)).toHaveLength(3);
    expect(html).toContain('role="progressbar"');
    expect(html).toMatch(/<input[^>]*type="checkbox"/);
  });
  it('keeps every control in the tab sequence (no positive tabindex)', () => {
    expect(html).not.toMatch(/tabindex="[1-9]/);
    const order = tags(/<(button|input|a)\b[^>]*>/g);
    expect(order.length).toBeGreaterThan(15);
    expect(order[0]).toContain('<button');
  });
});
