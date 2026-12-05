import { expect, test } from '@playwright/test';
import { openHomeA, refTag } from './home-a';
import { openMenu, pickMenuItem } from './helpers/kit';

// G2: menus open on click, support arrow keys, Enter selects, Esc closes.
test('G2 model menu: click opens, arrows move, Enter selects, Esc closes', async ({ page }) => {
  await openHomeA(page);
  const chip = page.getByTestId('model-chip');
  const menu = page.getByRole('menu');
  await chip.click();
  await expect(menu).toBeVisible();
  await expect(page.getByRole('menuitemradio', { name: /Seedance 2.5/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: /Kling 3.0/ })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitemradio', { name: 'Manage providers' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: /Kling 3.0/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(chip).toHaveText('Kling 3.0');

  await chip.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(chip).toBeFocused();
  await expect(chip).toHaveText('Kling 3.0');
});

test('G2 tag menu: click opens, arrows move, Enter selects, Esc closes', async ({ page }) => {
  await openHomeA(page);
  const menu = await openMenu(page, refTag(page, 'r4'), 'Tag');
  await expect(page.getByRole('menuitem', { name: 'Reference' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: 'Last frame' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(refTag(page, 'r4')).toHaveText('Last frame');

  // pickMenuItem: choose by click as well
  await openMenu(page, refTag(page, 'r4'), 'Tag');
  await pickMenuItem(menu, 'Reference');
  await expect(menu).toHaveCount(0);
  await expect(refTag(page, 'r4')).toHaveText('Reference');

  await openMenu(page, refTag(page, 'r4'), 'Tag');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(refTag(page, 'r4')).toBeFocused();
});
