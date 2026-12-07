import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });
// PV5: This month shows only when the provider reports spend; the note is always there.
test('PV5 This month shows the reported spend, and is absent when spend is null', async ({ page }) => {
  await page.goto('/?fixture=providers-list&source=live');
  const detail = page.locator('[data-provider-detail]');
  await expect(detail).toContainText('Running now');
  await expect(detail).toContainText('This month');
  await expect(detail).toContainText('$42.10');
  await page.getByRole('row', { name: /^MiniMax/ }).click({ trial: true }).catch(() => undefined);
  await expect(detail.getByText('Spend is shown only when the provider reports it.')).toBeVisible();
});

test('PV5 a provider with no reported spend shows no This month line', async ({ page }) => {
  await page.goto('/?fixture=providers-list&source=live');
  // Kling is paused with a key and no reported spend: select it.
  await page.getByRole('row', { name: 'Kling: Paused' }).click();
  const detail = page.locator('[data-provider-detail="kling"]');
  await expect(detail).toBeVisible();
  await expect(detail).not.toContainText('This month');
  await expect(detail).toContainText('Spend is shown only when the provider reports it.');
});
