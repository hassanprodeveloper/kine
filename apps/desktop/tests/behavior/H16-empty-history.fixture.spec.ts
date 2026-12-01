import { expect, test } from '@playwright/test';

// H16 on the live-seeded Home (S5-T15): an empty studio shows how it works and New project, not the grid.
test('H16 live: empty history shows how it works and New project, no grid', async ({ page }) => {
  await page.goto('/?fixture=home-a-empty&source=live');
  const empty = page.getByTestId('how-it-works');
  await expect(empty).toBeVisible();
  await expect(empty.locator('.k-empty__title')).toHaveText('Nothing generated yet');
  await expect(empty.locator('.k-mini')).toHaveCount(3);
  await expect(page.getByTestId('history-grid')).toHaveCount(0);
  await expect(page.getByTestId('history-count')).toHaveCount(0);
});

test('H16 live: New project opens the name form that calls project.create', async ({ page }) => {
  await page.goto('/?fixture=home-a-empty&source=live');
  await page.getByTestId('how-it-works').getByRole('button', { name: 'New project' }).click();
  await expect(page.getByRole('textbox', { name: 'Project name' })).toBeVisible();
});
