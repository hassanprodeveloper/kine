import { expect, test, type Page } from '@playwright/test';

// C1 on the live-seeded fixtures (PLAN.final S2-T19, Build amendment 3): the canvas opens at zoom 1 so the zoom pill
// reads 100 % like the reference, and the zoom value resets to 100 %.
async function scale(page: Page): Promise<number> {
  return page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
}

for (const screen of ['canvas-full-pipeline', 'canvas-app-view']) {
  test(`C1 ${screen} (live-seeded) opens at viewport scale 1`, async ({ page }) => {
    await page.goto(`/?fixture=${screen}&source=live`);
    await expect(page.locator('.react-flow__viewport')).toBeAttached({ timeout: 15_000 });
    await expect.poll(() => scale(page)).toBe(1);
  });
}

test('C1 canvas-app-view (live-seeded) pill reads 100 % and a click on the level resets after a zoom out', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const pill = page.locator('.k-zoom');
  await expect(pill).toContainText('100%');
  await pill.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(() => scale(page)).toBeLessThan(1);
  await pill.getByRole('button', { name: 'Reset zoom to 100%' }).click();
  await expect.poll(() => scale(page)).toBe(1);
  await expect(pill).toContainText('100%');
});
