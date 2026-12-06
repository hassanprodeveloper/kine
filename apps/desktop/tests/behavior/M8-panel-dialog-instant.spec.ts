import { expect, test } from '@playwright/test';

// M8: page and panel changes are instant: no transition or animation on the scene panel or the dialog.
test.describe('fixture', () => {
  test.use({ viewport: { width: 1440, height: 1640 } });

  test('M8 the scene panel and the kit ModalOverlay, Modal and Dialog have no transition or animation and show at full opacity', async ({ page }) => {
    await page.goto('/?fixture=scene-review');
    await page.getByRole('complementary', { name: 'Scene details' }).getByRole('button', { name: 'Approve scene' }).click();
    // Read in the same task as the click lands: the dialog must already be at its final state.
    const motion = await page.evaluate(() =>
      ['aside[aria-label="Scene details"]', '.react-aria-ModalOverlay', '.react-aria-Modal', '.react-aria-Dialog'].map((s) => {
        const el = document.querySelector(s);
        if (el === null) return { s, present: false, still: false, opacity: '' };
        const cs = getComputedStyle(el);
        const noTransition = cs.transitionDuration.split(',').every((d) => parseFloat(d) === 0);
        const noAnimation = cs.animationName.split(',').every((n) => n.trim() === 'none');
        return { s, present: true, still: noTransition && noAnimation && el.getAnimations().length === 0, opacity: cs.opacity };
      }),
    );
    for (const m of motion) expect(m).toEqual({ s: m.s, present: true, still: true, opacity: '1' });
  });
});

// DL-90 on the live ProjectScreen (live-seeded fixture): no Outline/Assets switch and no Share (DL-77). The Canvas/List switch is product since V14-T16.
test('M8 live-seeded: no shell switch and no Share', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Assets', exact: true })).toHaveCount(0);
  await expect(inspector).toBeVisible();
  // Opening the canvas sends no user command: only the read-only `shot.preflight` each shot card runs on mount (V17-T16).
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string }[] }).__kineFixtureCommands.map((c) => c.type));
  expect(sent.filter((t) => t !== 'shot.preflight')).toEqual([]);
});
