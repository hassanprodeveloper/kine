import { expect, test } from '@playwright/test';

// H16 on the live-seeded Home (S5-T15): an empty studio shows how it works and New film, not the grid.
test('H16 live: empty history shows how it works and New film, no grid', async ({ page }) => {
  await page.goto('/?fixture=home-a-empty&source=live');
  const empty = page.getByTestId('how-it-works');
  await expect(empty).toBeVisible();
  await expect(empty.getByTestId('how-title')).toHaveText('Nothing generated yet');
  await expect(empty.getByTestId('how-step')).toHaveCount(3);
  await expect(page.getByTestId('history-grid')).toHaveCount(0);
  await expect(page.getByTestId('history-count')).toHaveCount(0);
});

test('H16 live: New film opens the name form that calls project.create', async ({ page }) => {
  await page.goto('/?fixture=home-a-empty&source=live');
  await page.getByTestId('how-it-works').getByRole('button', { name: 'New film' }).click();
  await expect(page.getByRole('textbox', { name: 'Film name' })).toBeVisible();
});
