import { expect, test } from '@playwright/test';

// DL-87 (2): hovering a bottom-toolbar button opens its tooltip above the toolbar, clear of the status bar.
test('DL87 Tidy up tooltip opens above the toolbar and misses the status bar', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const toolbar = page.locator('.k-ctoolbar');
  await expect(toolbar).toBeVisible({ timeout: 15_000 });
  await toolbar.getByRole('button', { name: 'Tidy up' }).hover();
  const tip = page.getByRole('tooltip', { name: /Tidy up/ });
  await expect(tip).toBeVisible();
  const t = (await tip.boundingBox())!;
  const bar = (await toolbar.boundingBox())!;
  expect(t.y + t.height).toBeLessThanOrEqual(bar.y + 1);
  const status = await page.locator('.k-statusbar').boundingBox();
  if (status) expect(t.y + t.height <= status.y || t.y >= status.y + status.height).toBe(true);
});
