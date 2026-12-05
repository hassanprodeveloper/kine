import { expect, test } from '@playwright/test';
import { openHomeLive } from './home-a-live';

// H3 on the live Home: grouped by provider, only the selected type, selection checked, Manage providers last.
test('H3 live: the video menu is grouped by provider with the selection checked and Manage providers last', async ({ page }) => {
  await openHomeLive(page);
  await page.getByTestId('model-chip').click();
  const menu = page.getByRole('menu');
  await expect(menu.locator('header')).toHaveText(['BytePlus', 'Kling', 'MiniMax']);
  await expect(menu.getByRole('menuitemradio').locator('span:first-of-type')).toHaveText(['Seedance 2.5', 'Kling 3.0', 'Hailuo 02', 'Manage providers']);
  const checked = menu.getByRole('menuitemradio', { checked: true });
  await expect(checked).toHaveCount(1);
  await expect(checked).toContainText('Seedance 2.5');
  await expect(menu.getByRole('separator')).toHaveCount(1);
});

test('H3 live: the image menu lists only image models', async ({ page }) => {
  await openHomeLive(page);
  await page.getByRole('radio', { name: 'Image', exact: true }).click();
  await page.getByTestId('model-chip').click();
  const menu = page.getByRole('menu');
  await expect(menu.locator('header')).toHaveText(['BytePlus', 'Google']);
  await expect(menu.getByRole('menuitemradio').locator('span:first-of-type')).toHaveText(['Seedream 4.0', 'Nano Banana', 'Manage providers']);
});
