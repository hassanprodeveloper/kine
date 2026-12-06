import { expect, test, type Locator } from '@playwright/test';
import { openHomeA, tokenColor } from './home-a';

// M1: hover, press and switch changes are 120 ms ease-out, colour and background only.
async function transition(el: Locator) {
  return el.evaluate((n) => {
    const cs = getComputedStyle(n);
    return { property: cs.transitionProperty, duration: cs.transitionDuration, timing: cs.transitionTimingFunction };
  });
}

test('M1 kit button hover is a 120 ms background transition with no transform', async ({ page }) => {
  await openHomeA(page);
  const btn = page.locator('[data-testid="gen-card"][data-state="failed"]').getByRole('button', { name: 'Retry' });
  // The kit Button (K/Button.css) transitions background-color and color over 120 ms.
  const t = await transition(btn);
  expect(t.property).toContain('background-color');
  expect(t.duration.split(', ')[0]).toBe('0.12s');
  const rest = await btn.evaluate((n) => getComputedStyle(n).backgroundColor);
  await btn.hover();
  await expect.poll(() => btn.evaluate((n) => getComputedStyle(n).backgroundColor)).not.toBe(rest);
  await expect(btn).toHaveCSS('transform', 'none');
});

test('M1 kit ToggleButton hover is a 120 ms background transition with no transform', async ({ page }) => {
  // The kit ToggleButton (K/ToggleButton.css) transitions background-color over 120 ms, so the old test.fail is gone.
  await openHomeA(page);
  const chip = page.getByRole('button', { name: 'Favorites' });
  await chip.hover();
  await expect(chip).toHaveCSS('background-color', await tokenColor(page, '--surface-hover'));
  await expect(chip).toHaveCSS('transform', 'none');
  const t = await transition(chip);
  expect(t.property).toContain('background-color');
  expect(t.duration.split(', ')[0]).toBe('0.12s');
});
