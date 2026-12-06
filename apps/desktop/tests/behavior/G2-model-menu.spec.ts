import { expect, test } from '@playwright/test';
import { openHomeLive } from './home-a-live';

// G2 on the live model picker (U11-T02): click opens with the search field focused, ArrowDown enters the list,
// arrows move, Enter selects, Esc closes and returns focus to the chip; typing filters by model or provider name.
test('G2 live model picker: click opens, arrows move, Enter selects, Esc closes', async ({ page }) => {
  await openHomeLive(page);
  const chip = page.getByTestId('model-chip');
  const picker = page.getByRole('dialog', { name: 'Model' });
  await chip.click();
  await expect(picker).toBeVisible();
  await expect(picker.getByRole('searchbox', { name: 'Search models' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { name: /Seedance 2.5/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { name: /Kling 3.0/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(picker).toHaveCount(0);
  await expect(chip).toHaveText('Kling 3.0');
  await chip.click();
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await expect(chip).toBeFocused();
});

test('G2 live model picker: typing filters by model or provider name and an empty result says so', async ({ page }) => {
  await openHomeLive(page);
  await page.getByTestId('model-chip').click();
  const picker = page.getByRole('dialog', { name: 'Model' });
  await page.keyboard.type('hai');
  await expect(picker.getByRole('option')).toHaveText([/Hailuo 02/]);
  await page.getByRole('searchbox', { name: 'Search models' }).fill('byteplus');
  await expect(picker.getByRole('option')).toHaveText([/Seedance 2.5/]);
  await page.getByRole('searchbox', { name: 'Search models' }).fill('zzz');
  await expect(picker.getByText('No models match')).toBeVisible();
});

test('G2 live model picker: Manage providers is in the footer and closes the picker', async ({ page }) => {
  await openHomeLive(page);
  await page.getByTestId('model-chip').click();
  await page.getByRole('dialog', { name: 'Model' }).getByRole('button', { name: 'Manage providers' }).click();
  await expect(page.getByRole('dialog', { name: 'Model' })).toHaveCount(0);
});
