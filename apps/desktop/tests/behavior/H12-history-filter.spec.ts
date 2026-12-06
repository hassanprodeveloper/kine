import { expect, test } from '@playwright/test';
import { openHomeA } from './home-a';

// H12: All, Images, Videos set the type; Favorites is a separate toggle that combines with it; the count text
// reflects the filtered set. The unfiltered count is the whole history (128, home-a-history.html); 12 cards are loaded.
test('H12 type filter and Favorites combine and the count follows the filtered set', async ({ page }) => {
  await openHomeA(page);
  const filter = page.getByRole('radiogroup', { name: 'Filter' });
  const favorites = page.getByRole('button', { name: 'Favorites' });
  const count = page.getByTestId('history-count');
  const cards = page.getByTestId('history-grid').getByTestId('gen-card');

  await expect(count).toHaveText('128 generations · saved on this computer');
  await expect(cards).toHaveCount(12);

  await filter.getByRole('radio', { name: 'Images' }).click();
  await expect(filter.getByRole('radio', { name: 'Images' })).toHaveAttribute('aria-checked', 'true');
  await expect(filter.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'false');
  await expect(cards).toHaveCount(4);
  await expect(count).toHaveText('4 generations · saved on this computer');

  await favorites.click();
  await expect(favorites).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(2);
  await expect(count).toHaveText('2 generations · saved on this computer');
  // Favorites stays on when the type changes.
  await filter.getByRole('radio', { name: 'Videos' }).click();
  await expect(favorites).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(1);
  await expect(count).toHaveText('1 generation · saved on this computer');

  await filter.getByRole('radio', { name: 'All' }).click();
  await expect(cards).toHaveCount(3);
  await expect(count).toHaveText('3 generations · saved on this computer');

  await favorites.click();
  await expect(favorites).toHaveAttribute('aria-pressed', 'false');
  await expect(cards).toHaveCount(12);
});
