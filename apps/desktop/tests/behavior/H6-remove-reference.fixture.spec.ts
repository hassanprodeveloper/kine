import { expect, test } from '@playwright/test';
import { openHomeA } from './home-a';

// H6: Remove (x) on a tile removes it immediately.
test('H6 the x on a reference tile removes that tile at once', async ({ page }) => {
  await openHomeA(page);
  const tiles = page.getByRole('grid', { name: 'References' }).getByRole('row');
  await expect(tiles).toHaveCount(6);
  await expect(page.getByTestId('refs-counter')).toHaveText('4 of 9 images · 1 of 3 videos · 1 of 3 audio');
  await page.locator('[data-ref="r2"]').getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('[data-ref="r2"]')).toHaveCount(0);
  await expect(tiles).toHaveCount(5);
  // Focus stays in the strip after a remove.
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[aria-label="References"]'))).toBe(true);
  await expect(page.getByTestId('refs-counter')).toHaveText('3 of 9 images · 1 of 3 videos · 1 of 3 audio');
});
