import { expect, test } from '@playwright/test';

// G4: one app-wide Banner at a time under the title bar; the most severe wins.
test('G4 only the most severe banner shows, directly under the title bar', async ({ page }) => {
  await page.goto('/?fixture=shell-home&banners=back-online,offline');
  const banners = page.locator('[data-shell="banner"]');
  await expect(banners).toHaveCount(1);
  await expect(banners).toHaveAttribute('data-banner', 'offline');
  await expect(banners).toHaveText("You're offline. Generations will resume when you're back online.");
  const bar = await page.locator('[data-shell="titlebar"]').boundingBox();
  const banner = await banners.boundingBox();
  expect(banner?.y).toBe((bar?.y ?? 0) + (bar?.height ?? 0));
  await page.goto('/?fixture=shell-home&banners=back-online');
  await expect(banners).toHaveAttribute('data-banner', 'back-online');
  await page.goto('/?fixture=shell-home');
  await expect(banners).toHaveCount(0);
});
