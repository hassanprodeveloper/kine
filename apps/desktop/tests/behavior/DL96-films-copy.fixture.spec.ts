import { expect, test } from '@playwright/test';

// DL-96 (1), (3) on the live-seeded Home: the shell and Home say "film", never "project".
test('DL96 live: sidebar heading, New film button, row menu and Home copy say film', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const side = page.locator('[data-shell="sidebar"]');
  await expect(side.getByText('Films', { exact: true })).toBeVisible();
  await expect(side.getByRole('button', { name: 'New film' })).toBeVisible();
  await side.getByRole('row').first().click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Rename film' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Export film folder' })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Move film to trash' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-screen="home"]')).not.toContainText(/\bprojects?\b/i);
});
