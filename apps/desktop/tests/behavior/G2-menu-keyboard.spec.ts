import { expect, test } from '@playwright/test';
import { openHomeA, refTag } from './home-a';

// G2: menus open on click, support arrow keys, Enter selects, Esc closes.
test('G2 model menu: click opens, arrows move, Enter selects, Esc closes', async ({ page }) => {
  await openHomeA(page);
  const chip = page.getByTestId('model-chip');
  const menu = page.getByRole('menu', { name: 'Model' });
  await chip.click();
  await expect(menu).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /Seedance 2.5/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: /Kling 3.0/ })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: 'Manage providers' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: /Kling 3.0/ })).toBeFocused();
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
  const menu = page.getByRole('menu', { name: 'Tag' });
  await refTag(page, 'r4').click();
  await expect(menu).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Reference' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: 'Last frame' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(refTag(page, 'r4')).toHaveText('Last frame');

  await refTag(page, 'r4').click();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(refTag(page, 'r4')).toBeFocused();
});
