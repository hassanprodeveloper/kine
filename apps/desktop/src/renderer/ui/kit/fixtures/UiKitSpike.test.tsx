// @vitest-environment jsdom
// P0-T01: role-based keyboard checks of the ui-kit-spike fixture.
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import UiKitSpike from './UiKitSpike';

afterEach(cleanup);

describe('ui-kit-spike keyboard and roles', () => {
  it('finds controls by role and accessible name', () => {
    render(<UiKitSpike />);
    for (const name of ['Primary', 'Secondary', 'Quiet', 'Open dialog', 'Generate', 'Play', 'Back one frame', 'Forward one frame', 'Mute', 'Fullscreen']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(screen.getAllByRole('slider').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Script', 'Shots', 'Takes']);
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it('Tab reaches the controls in document order and shows the focus ring', async () => {
    const user = userEvent.setup();
    render(<UiKitSpike />);
    const seen: Element[] = [];
    for (let i = 0; i < 40; i++) {
      await user.tab();
      const el = document.activeElement;
      if (el === null || el === document.body || seen.includes(el)) break;
      seen.push(el);
    }
    const names = seen.map((e) => e.getAttribute('aria-label') ?? e.textContent ?? '');
    expect(names[0]).toContain('theme');
    for (const n of ['Primary', 'Secondary', 'Quiet', 'Open dialog', 'Play', 'Back one frame', 'Forward one frame', 'Mute', 'Fullscreen']) {
      expect(names.some((x) => x.includes(n))).toBe(true);
    }
    expect(names.indexOf('Play')).toBeLessThan(names.indexOf('Fullscreen'));
    expect(seen.filter((e) => e.getAttribute('role') === 'slider' || e.getAttribute('type') === 'range').length).toBeGreaterThanOrEqual(2);
    // the kit styles the ring on [data-focus-visible]; keyboard focus must set it
    await user.tab({ shift: true });
    const focused = document.activeElement as HTMLElement;
    expect(focused.closest('[data-focus-visible]') ?? focused.hasAttribute('data-focus-visible')).toBeTruthy();
  });
});
