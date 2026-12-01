import { expect, test } from '@playwright/test';
import { openHomeLive } from './home-a-live';

// H1 on the live Home (stub engine, `catalog.models`): switching type picks the first available model of that type;
// with none the chip reads "No model". (The fixture twin is H1-type-filters-models.fixture.spec.ts.)
test('H1 live: switching type selects the first available model of that type', async ({ page }) => {
  await openHomeLive(page);
  const chip = page.getByTestId('model-chip');
  await expect(chip).toHaveText('Seedance 2.5');
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  await expect(chip).toHaveText('Seedream 4.0');
  await expect(page.getByRole('button', { name: 'Generate image' })).toBeVisible();
  await chip.click();
  await page.getByRole('menuitem', { name: /Nano Banana/ }).click();
  await expect(chip).toHaveText('Nano Banana');
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await expect(chip).toHaveText('Seedance 2.5');
});

test('H1 live: with no model of the type the chip reads No model and opens no menu', async ({ page }) => {
  await openHomeLive(page, '&models=video');
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  const chip = page.getByTestId('model-chip');
  await expect(chip).toHaveText('No model');
  await chip.click();
  await expect(page.getByRole('menu', { name: 'Model' })).toHaveCount(0);
});
