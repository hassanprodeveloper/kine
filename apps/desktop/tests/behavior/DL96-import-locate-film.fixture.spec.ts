import { expect, test } from '@playwright/test';

// DL-96: Import film is enabled and asks the engine to import a film folder; Locate… is offered only on a missing film.
type Sent = { type: string; payload: unknown }[];

test('DL96 Import film sends project.import; a film that is present has no Locate…', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const side = page.locator('[data-shell="sidebar"]');
  const importBtn = side.getByRole('button', { name: 'Import film' });
  await expect(importBtn).toBeEnabled();
  await importBtn.click();
  await expect
    .poll(async () => (await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands)).map((c) => c.type))
    .toContain('project.import');
  await side.locator('[data-film-id]').first().locator('a').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Rename film' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Locate…' })).toHaveCount(0);
});
