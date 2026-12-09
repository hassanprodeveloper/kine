import { expect, test } from '@playwright/test';

// DL-96: Import film is hidden from the UI (command kept); Locate… is offered only on a missing film.
type Sent = { type: string; payload: unknown }[];

test('DL96 Import film is hidden; a film that is present has no Locate…', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const side = page.locator('[data-shell="sidebar"]');
  // Import film is hidden from the sidebar for now (the project.import command stays); the row actions button opens the menu.
  await expect(side.getByRole('button', { name: 'Import film' })).toHaveCount(0);
  await side.getByRole('row').first().click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Rename film' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Locate…' })).toHaveCount(0);
});
