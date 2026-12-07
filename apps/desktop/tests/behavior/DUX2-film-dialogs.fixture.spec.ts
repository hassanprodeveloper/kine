import { expect, test } from '@playwright/test';

// DUX2 (a dirty modal ignores a backdrop click) and DUX5 (fits 1100×700, body scrolls) on the Film node's Guide, Film context
// and Preferences dialogs (U6-T03).
const URL = '/?fixture=canvas-film-settings&source=live';

test.use({ viewport: { width: 1100, height: 700 } });

test('DUX2 Guide: an edited draft ignores a backdrop click, Escape closes', async ({ page }) => {
  await page.goto(URL);
  await page.getByTestId('film-settings-node').getByRole('button', { name: 'Guide', exact: true }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Film guide' });
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel('Film guide').fill('# Film guide\nEdited.');
  await page.mouse.click(5, 690);
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('DUX2 Preferences: clean, a backdrop click closes it', async ({ page }) => {
  await page.goto(URL);
  await page.getByTestId('film-settings-node').getByRole('button', { name: 'Preferences', exact: true }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Preferences' });
  await expect(dialog.getByRole('button', { name: /Video type/ })).toBeVisible();
  await page.mouse.click(5, 690);
  await expect(dialog).toHaveCount(0);
});

test('DUX5 Film context fits 1100×700 with heading and footer in view', async ({ page }) => {
  await page.goto(URL);
  await page.getByTestId('film-settings-node').getByRole('button', { name: 'Film context', exact: true }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Film context' });
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(700);
  await expect(dialog.getByRole('heading', { name: 'Film context' })).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Update with Claude' })).toBeInViewport();
});
