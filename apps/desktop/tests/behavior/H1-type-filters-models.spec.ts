import { expect, test } from '@playwright/test';
import { openHomeA } from './home-a';

// H1: choosing Image or Video filters the model list; a selection of the other type becomes the first configured
// model of the new type; with none configured the chip reads "No model" and opens Manage providers on click.
test('H1 switching type selects the first configured model of that type', async ({ page }) => {
  await openHomeA(page);
  const chip = page.getByTestId('model-chip');
  await expect(chip).toHaveText('Seedance 2.5');
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Image', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(chip).toHaveText('Seedream 4.0');
  await expect(page.getByRole('button', { name: 'Generate image' })).toBeVisible();

  await chip.click();
  await page.getByRole('menuitem', { name: /Nano Banana/ }).click();
  await expect(chip).toHaveText('Nano Banana');
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await expect(chip).toHaveText('Seedance 2.5');
});

test('H1 with no model of the type the chip reads No model and opens Manage providers', async ({ page }) => {
  await openHomeA(page, '&models=video');
  const root = page.locator('[data-manage-providers]');
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  const chip = page.getByTestId('model-chip');
  await expect(chip).toHaveText('No model');
  await expect(root).toHaveAttribute('data-manage-providers', '0');
  await chip.click();
  await expect(root).toHaveAttribute('data-manage-providers', '1');
  await expect(page.getByRole('menu', { name: 'Model' })).toHaveCount(0);
});
