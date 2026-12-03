import { expect, test } from '@playwright/test';
import { openHomeLive } from './home-a-live';

// H6 on the live Home: Remove (x) on a tile removes it immediately and the counter follows.
test('H6 live: the x on a reference tile removes that tile at once', async ({ page }) => {
  await openHomeLive(page);
  const tiles = page.locator('.k-refs .k-ref:not(.k-ref--add)');
  for (let i = 0; i < 2; i++) await page.locator('.k-ref--add').click();
  await expect(tiles).toHaveCount(2);
  await expect(page.getByTestId('refs-counter')).toHaveText(/^2 of \d+ images/);
  const first = tiles.first();
  const id = await first.getAttribute('data-ref');
  await first.getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator(`[data-ref="${id}"]`)).toHaveCount(0);
  await expect(tiles).toHaveCount(1);
  await expect(page.getByTestId('refs-counter')).toHaveText(/^1 of \d+ images/);
});
