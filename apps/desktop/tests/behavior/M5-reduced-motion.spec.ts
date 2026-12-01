import { expect, test } from '@playwright/test';

// M5 on the live-seeded screens: with prefers-reduced-motion: reduce, no element has an animation or a transition.
for (const screen of ['canvas-app-view', 'setup-a1-welcome', 'providers-list', 'skills-list-editor']) {
  test(`M5 live-seeded ${screen}: reduced motion removes every animation and transition`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/?fixture=${screen}&source=live`);
    await page.waitForLoadState('networkidle');
    const bad = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('*'))
        .filter((el) => {
          const cs = getComputedStyle(el);
          return cs.animationName.split(',').some((n) => n.trim() !== 'none') || cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0);
        })
        .map((el) => String(el.className)),
    );
    expect(bad).toEqual([]);
  });
}
