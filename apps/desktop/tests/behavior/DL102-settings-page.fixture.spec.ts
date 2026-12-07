import { expect, test } from '@playwright/test';

// DL-102: the sidebar's Settings entry opens a page with Storage and Setup; Reveal sends the command; Run setup again opens Welcome.
test('DL102 settings page: sidebar entry, Storage and Setup', async ({ page }) => {
  await page.goto('/?fixture=settings-page&source=live');
  await expect(page.locator('[data-shell="sidebar"]').getByText('Settings')).toBeVisible();
  await page.locator('[data-shell="sidebar"]').getByRole('option', { name: 'Providers' }).click();
  await page.locator('[data-shell="sidebar"]').getByRole('option', { name: 'Settings' }).click();
  const storage = page.locator('[data-settings-section="storage"]');
  await expect(storage).toContainText('/Users/hassan/Kine');
  await expect(storage).toContainText('GB free on this drive');
  await expect(page.locator('[data-settings-section="setup"]')).toContainText('Run setup again');
});

test('DL102 Reveal data folder sends app.revealDataFolder', async ({ page }) => {
  await page.goto('/?fixture=settings-page&source=live');
  await page.getByRole('button', { name: 'Reveal data folder' }).click();
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string }[] }).__kineFixtureCommands);
  expect(sent.map((c) => c.type)).toContain('app.revealDataFolder');
});

test('DL102 Run setup again shows the Welcome step', async ({ page }) => {
  await page.goto('/?fixture=settings-page&source=live');
  await page.getByRole('button', { name: 'Run setup again' }).click();
  await expect(page.getByText('Stays on this computer')).toBeVisible();
});
