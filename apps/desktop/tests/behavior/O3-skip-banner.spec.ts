import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });
// O3: after Skip for now, Home shows "Setup is not finished." with Finish setup, which reopens the setup.
test('O3 the Skip banner shows on Home only after Skip, and its link reopens setup', async ({ page }) => {
  await page.goto('/?fixture=setup-a1-welcome&source=live');
  await expect(page.locator('[data-shell="banner"]')).toHaveCount(0);
  // Keep the seeded rejected key out of Home's banner slot: this spec is about the Skip banner.
  await page.evaluate(() => ((window as unknown as { __kineS6Answers: Record<string, unknown> }).__kineS6Answers = { 'provider.list': { providers: [] } }));
  await page.getByRole('button', { name: 'Skip for now' }).click();
  const banner = page.locator('[data-shell="banner"]');
  await expect(banner).toContainText('Setup is not finished.');
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
  await expect(page.locator('[data-shell="banner"]')).toHaveCount(0);
});
