import { expect, test } from '@playwright/test';

// C8: clicking an outline row selects it and pans the canvas to that node.
// Presentational fixture: the pan request is recorded on the canvas as `data-pan-to`, and the node shows selected (C3).
test('C8 clicking an outline row selects it and asks the canvas to pan to its node', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view');
  const row = (id: string) => page.locator(`[data-outline="${id}"]`);
  const canvas = page.locator('.k-canvas');
  await row('script').waitFor();

  // Reference state: the S02 row is selected, no pan requested yet.
  await expect(row('s02')).toHaveClass(/k-tree__row--selected/);
  await expect(row('s02')).toHaveAttribute('aria-selected', 'true');
  await expect(canvas).not.toHaveAttribute('data-pan-to');

  await row('script').click();
  await expect(row('script')).toHaveClass(/k-tree__row--selected/);
  await expect(row('script')).toHaveAttribute('aria-selected', 'true');
  await expect(row('s02')).not.toHaveClass(/k-tree__row--selected/);
  await expect(page.locator('.k-tree__row--selected')).toHaveCount(1);
  await expect(canvas).toHaveAttribute('data-pan-to', 'script');
  await expect(page.locator('[data-node="script"]')).toHaveClass(/k-node--selected/);

  // Keyboard activation does the same.
  await row('film').focus();
  await page.keyboard.press('Enter');
  await expect(row('film')).toHaveClass(/k-tree__row--selected/);
  await expect(canvas).toHaveAttribute('data-pan-to', 'film');
  await expect(page.locator('[data-node="film"]')).toHaveClass(/k-node--selected/);
  await expect(page.locator('[data-node="script"]')).not.toHaveClass(/k-node--selected/);
});
