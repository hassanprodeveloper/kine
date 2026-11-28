import { expect, test } from '@playwright/test';

// H16: with no history, the "how it works" state with New project replaces the grid.
// (First submit swapping it for the grid needs send, H7: blocked, D2.)
test('H16 empty history shows how it works and New project instead of the grid', async ({ page }) => {
  await page.goto('/?fixture=home-a-empty');
  const empty = page.getByTestId('how-it-works');
  await expect(empty).toBeVisible();
  await expect(empty.locator('.k-empty__title')).toHaveText('Nothing generated yet');
  await expect(empty.getByRole('button', { name: 'New project' })).toBeVisible();
  await expect(page.getByTestId('history-grid')).toHaveCount(0);
  await expect(page.getByTestId('history-count')).toHaveCount(0);
});

test('H16 with history the grid shows and how it works does not', async ({ page }) => {
  await page.goto('/?fixture=home-a-history');
  await expect(page.getByTestId('history-grid')).toBeVisible();
  await expect(page.getByTestId('how-it-works')).toHaveCount(0);
});
