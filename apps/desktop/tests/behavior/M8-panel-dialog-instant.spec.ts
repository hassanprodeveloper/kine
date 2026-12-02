import { expect, test } from '@playwright/test';

// M8: page and panel changes are instant: no transition or animation on the scene panel or the dialog.
test.describe('fixture', () => {
  test.use({ viewport: { width: 1440, height: 1640 } });

  test('M8 .k-detail, .k-scrim and .k-dialog have no transition or animation and show at full opacity', async ({ page }) => {
    await page.goto('/?fixture=scene-review');
    await page.getByRole('complementary', { name: 'Scene details' }).getByRole('button', { name: 'Approve scene' }).click();
    // Read in the same task as the click lands: the dialog must already be at its final state.
    const motion = await page.evaluate(() =>
      ['.k-detail', '.k-scrim', '.k-dialog'].map((s) => {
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

// U26 on the live ProjectScreen (live-seeded fixture): the Outline/Assets switch renders as
// drawn and does nothing (DL-77: no Share button): no command goes out, the drawn item stays on, the open panel stays.
test('M8 live-seeded: the shell switch is inert and there is no Share', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Assets', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Outline', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Assets', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'List', exact: true })).toHaveCount(0);
  await expect(inspector).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __kineFixtureCommands: unknown[] }).__kineFixtureCommands)).toEqual([]);
});
