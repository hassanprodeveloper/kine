import { expect, test } from '@playwright/test';

// M2/M4 live (S7-T03): the live-seeded canvas has no transition or animation on nodes or video cards, and the
// live-seeded S6 screens keep every duration within 200 ms (indeterminate progress excepted).
test('M4 live-seeded: canvas nodes have no transition or animation', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await page.locator('[data-kind]').first().waitFor();
  const bad = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-kind], [data-card-state]'))
      .filter((el) => {
        const cs = getComputedStyle(el);
        return cs.animationName !== 'none' || [...cs.transitionDuration.split(',')].some((d) => parseFloat(d) > 0);
      })
      .map((el) => el.className),
  );
  expect(bad).toEqual([]);
});

test('M2 live-seeded: no running animation or transition exceeds 200 ms outside the two named keyframes', async ({ page }) => {
  for (const screen of ['setup-a1-welcome', 'providers-list', 'skills-list-editor']) {
    await page.goto(`/?fixture=${screen}&source=live`);
    await page.waitForLoadState('networkidle');
    const long = await page.evaluate(() =>
      document.getAnimations().filter((a) => {
        const t = a.effect?.getComputedTiming();
        const name = (a as CSSAnimation).animationName ?? '';
        return t !== undefined && Number(t.duration) > 200 && name !== 'k-slide' && name !== 'k-spin';
      }).length,
    );
    expect(long, screen).toBe(0);
  }
});
