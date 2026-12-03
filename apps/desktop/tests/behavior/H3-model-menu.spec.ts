import { expect, test } from '@playwright/test';
import { menuItems } from './home-a';
import { openHomeLive } from './home-a-live';

// H3 on the live Home: grouped by provider, only the selected type, selection checked, Manage providers last.
test('H3 live: the video menu is grouped by provider with the selection checked and Manage providers last', async ({ page }) => {
  await openHomeLive(page);
  await page.getByTestId('model-chip').click();
  const menu = page.getByRole('menu', { name: 'Model' });
  await expect(menu.locator('.k-menu__head')).toHaveText(['BytePlus', 'Kling', 'MiniMax']);
  await expect(menuItems(page, 'Model').locator('span:first-of-type')).toHaveText(['Seedance 2.5', 'Kling 3.0', 'Hailuo 02', 'Manage providers']);
  const checked = menu.locator('.k-menu__item--on');
  await expect(checked).toHaveCount(1);
  await expect(checked).toContainText('Seedance 2.5');
  await expect(menu.locator('.k-menu__sep')).toHaveCount(1);
});

test('H3 live: the image menu lists only image models', async ({ page }) => {
  await openHomeLive(page);
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  await page.getByTestId('model-chip').click();
  await expect(page.getByRole('menu', { name: 'Model' }).locator('.k-menu__head')).toHaveText(['BytePlus', 'Google']);
  await expect(menuItems(page, 'Model').locator('span:first-of-type')).toHaveText(['Seedream 4.0', 'Nano Banana', 'Manage providers']);
});
