import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });
// O6: in setup, a key test while offline shows Paused on the provider row and the help line, never a failure; the key is kept.
test('O6 an offline key test in setup shows Paused and no failure', async ({ page }) => {
  await page.goto('/?fixture=setup-a3-providers&source=live');
  await page.evaluate(() => ((window as unknown as { __kineS6Answers: Record<string, unknown> }).__kineS6Answers = { 'provider.testAndSave': { paused: 'offline' } }));
  const field = page.getByLabel('Kling key', { exact: true });
  await field.fill('sentinel-key-123456');
  await page.getByRole('button', { name: 'Test key' }).first().click();
  await expect(page.getByText("You're offline. Test it when you're back online.")).toBeVisible();
  const kling = page.locator('[data-setup-main] .k-setup', { hasText: 'Kling' });
  await expect(kling).toContainText('Paused');
  await expect(kling.getByText(/rejected|failed/i)).toHaveCount(0);
});
