import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });
// PV6 / O6: a key test while offline does not run; the row and the detail say Paused, never a failure.
test('PV6 an offline key test shows Paused on the row and no failure copy', async ({ page }) => {
  await page.goto('/?fixture=providers-list&source=live');
  await page.evaluate(() => ((window as unknown as { __kineS6Answers: Record<string, unknown> }).__kineS6Answers = { 'provider.testKey': { paused: 'offline' } }));
  await page.getByRole('button', { name: 'Test key' }).click();
  const row = page.locator('[data-provider-row="byteplus"]');
  await expect(row).toHaveAttribute('data-row-state', 'paused');
  await expect(row).toContainText('Paused');
  await expect(row).toContainText("You're offline. Test the key when you're back online.");
  await expect(page.locator('[data-provider-detail]')).toContainText("You're offline.");
  await expect(row.getByText(/rejected|failed/i)).toHaveCount(0);
  await expect(page.locator('[data-provider-detail]').getByText(/rejected|failed/i)).toHaveCount(0);
});
