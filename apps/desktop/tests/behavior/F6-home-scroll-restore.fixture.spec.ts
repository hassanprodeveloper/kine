import { expect, test } from '@playwright/test';

// F6 (DUX-O4): Home keeps its scroll when it remounts (a film closing). The live fixture remounts Home on a theme switch.
test('F6 live: Home restores the main-area scroll after a remount', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await page.goto('/?fixture=home-a-history&source=live');
  await page.getByTestId('history-grid').waitFor();
  const top = await page.evaluate(() => {
    const main = document.querySelector('main') as HTMLElement;
    main.scrollTop = 200;
    return main.scrollTop;
  });
  expect(top).toBeGreaterThan(0);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light'));
  await page.getByTestId('history-grid').waitFor();
  await expect.poll(() => page.evaluate(() => (document.querySelector('main') as HTMLElement).scrollTop)).toBeGreaterThan(0);
  const after = await page.evaluate(() => (document.querySelector('main') as HTMLElement).scrollTop);
  expect(Math.abs(after - top)).toBeLessThanOrEqual(1);
});
