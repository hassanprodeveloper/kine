// @vitest-environment jsdom
// P0-T01: role-based keyboard checks of the ui-kit-spike fixture.
import { cleanup, render, screen, within } from '@testing-library/react';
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
    expect(seen.filter((e) => e.getAttribute('role') === 'slider' || e.getAttribute('type') === 'range').length).toBeGreaterThanOrEqual(1); // the Seek slider is disabled until the clip's metadata loads (not in jsdom)
    // the kit styles the ring on [data-focus-visible]; keyboard focus must set it
    await user.tab({ shift: true });
    const focused = document.activeElement as HTMLElement;
    expect(focused.closest('[data-focus-visible]') ?? focused.hasAttribute('data-focus-visible')).toBeTruthy();
  });

  it('has a Player section: PlayerBar over the sample clip', () => {
    render(<UiKitSpike />);
    expect(screen.getByRole('heading', { name: 'Player' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Player' })).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Seek' })).toBeTruthy();
    expect(document.querySelector('video')?.getAttribute('src')).toBeTruthy();
  });

  it('shows the More components by role and name', () => {
    render(<UiKitSpike />);
    expect(screen.getByRole('grid', { name: 'Shots' })).toBeTruthy();
    expect(within(screen.getByRole('grid', { name: 'Shots' })).getAllByRole('row', { selected: true }).length).toBe(1);
    expect(screen.getByRole('treegrid', { name: 'Film outline' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Look' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sound' })).toBeTruthy();
    expect(screen.getByRole('toolbar', { name: 'Text tools' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bold' })).toBeTruthy();
    // react-aria-components 1.23 exposes the NumberField input as a textbox with aria-roledescription "Number field"
    expect(screen.getByRole('textbox', { name: 'Shots' }).getAttribute('aria-roledescription')).toBe('Number field');
    expect(screen.getByRole('searchbox', { name: 'Find' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Notes' })).toBeTruthy();
    expect(screen.getByRole('meter', { name: 'Budget used' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Reference files/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose files' })).toBeTruthy();
    expect(screen.getByRole('grid', { name: 'Moods' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Films' })).toBeTruthy();
    expect(screen.getAllByRole('separator').length).toBeGreaterThanOrEqual(2);
  });

  it('opens the ComboBox with Mara, Idris and Noor and shows its placeholder', async () => {
    const user = userEvent.setup();
    render(<UiKitSpike />);
    const input = screen.getByRole('combobox', { name: 'Character' });
    expect(input.getAttribute('placeholder')).toBe('Choose a character');
    await user.click(input);
    await user.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(expect.arrayContaining(['Mara', 'Idris', 'Noor']));
  });

  it('has the Rename shot and Long notes modals, with a DialogFooter and a scrolling body', async () => {
    const user = userEvent.setup();
    render(<UiKitSpike />);
    await user.click(screen.getByRole('button', { name: 'Long notes' }));
    const dialog = screen.getByRole('dialog', { name: 'Long notes' });
    expect(within(dialog).getAllByText(/^Note \d+\./).length).toBe(40);
    expect(within(dialog).getByRole('button', { name: 'Done' }).parentElement?.className).toContain('kit-DialogFooter');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Rename shot' }));
    expect(within(screen.getByRole('dialog', { name: 'Rename shot' })).getByRole('textbox', { name: 'Shot name' })).toBeTruthy();
  });

  it('names the theme the toggle switches to, from the document data-theme', async () => {
    render(<UiKitSpike />);
    expect(screen.getByRole('button', { name: 'Light theme' })).toBeTruthy();
    document.documentElement.setAttribute('data-theme', 'light');
    expect(await screen.findByRole('button', { name: 'Dark theme' })).toBeTruthy();
    document.documentElement.setAttribute('data-theme', 'dark');
    expect(await screen.findByRole('button', { name: 'Light theme' })).toBeTruthy();
  });
});
