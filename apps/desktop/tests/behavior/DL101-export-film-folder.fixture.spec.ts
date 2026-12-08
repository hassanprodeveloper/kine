import { expect, test } from '@playwright/test';

// DL-101 (4): "Export film folder…" is hidden from the film row menu for now (the command and handler stay).
test('DL101 the film row menu does not offer Export film folder…', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const side = page.locator('[data-shell="sidebar"]');
  await side.getByRole('row').first().click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Rename film' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Export film folder…' })).toHaveCount(0);
});
