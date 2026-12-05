import { expect, test } from '@playwright/test';
import { openHomeA } from './home-a';

// H3: model menu grouped by provider, only the selected type, selected item checked, Manage providers last.
// (Only providers with a saved key: the fixture lists configured providers only; no keyless model exists to hide.)
test('H3 video model menu is grouped by provider with the selection checked and Manage providers last', async ({ page }) => {
  await openHomeA(page);
  await page.getByTestId('model-chip').click();
  const menu = page.getByRole('menu');
  await expect(menu.locator('header')).toHaveText(['BytePlus', 'Kling', 'MiniMax']);
  const items = menu.getByRole('menuitemradio');
  await expect(items.locator('span:first-of-type')).toHaveText(['Seedance 2.5', 'Kling 3.0', 'Hailuo 02', 'Manage providers']);
  const checked = menu.getByRole('menuitemradio', { checked: true });
  await expect(checked).toHaveCount(1);
  await expect(checked).toContainText('Seedance 2.5');
  await expect(checked.locator('svg')).toHaveCount(1);
  await expect(items.last()).toHaveText('Manage providers');
  await expect(menu.getByRole('separator')).toHaveCount(1);
});

test('H3 image model menu lists only image models', async ({ page }) => {
  await openHomeA(page);
  await page.getByRole('radio', { name: 'Image', exact: true }).click();
  await page.getByTestId('model-chip').click();
  const menu = page.getByRole('menu');
  await expect(menu.locator('header')).toHaveText(['BytePlus', 'Google']);
  await expect(menu.getByRole('menuitemradio').locator('span:first-of-type')).toHaveText(['Seedream 4.0', 'Nano Banana', 'Manage providers']);
});
