import { expect, test } from '@playwright/test';

// M4: nothing animates node position or size; no transition or animation on a canvas node or video card.
test('M4 no canvas node or video card has a transition or an animation', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline');
  await page.locator('[data-node="film"]').waitFor();
  await page.locator('[data-node="scenes"]').hover();
  const moving = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-node], [data-card-state]'));
    return {
      count: els.length,
      bad: els
        .map((el) => {
          const cs = getComputedStyle(el);
          const durations = [...cs.transitionDuration.split(','), ...cs.animationDuration.split(',')].map((d) => parseFloat(d));
          return durations.some((d) => d > 0) || cs.animationName !== 'none' ? el.className : null;
        })
        .filter((x) => x !== null),
    };
  });
  expect(moving.count).toBeGreaterThan(20);
  expect(moving.bad).toEqual([]);
});
