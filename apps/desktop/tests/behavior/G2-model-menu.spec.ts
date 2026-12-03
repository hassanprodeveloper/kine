import { expect, test } from '@playwright/test';
import { openHomeLive } from './home-a-live';

// G2 on the live model menu: click opens, arrows move, Enter selects, Esc closes and returns focus to the chip.
test('G2 live model menu: click opens, arrows move, Enter selects, Esc closes', async ({ page }) => {
  await openHomeLive(page);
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
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(chip).toHaveText('Kling 3.0');
  await chip.click();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(chip).toBeFocused();
});
