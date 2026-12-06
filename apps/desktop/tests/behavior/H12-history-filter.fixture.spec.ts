import { expect, test } from '@playwright/test';

// H12 on the live Home screen (`studio.history` answered by the seed): the same flow as H12-history-filter.spec.ts.
test('H12 live-seeded: type filter and Favorites combine and the count follows the filtered set', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const filter = page.getByRole('radiogroup', { name: 'Filter' });
  const favorites = page.getByRole('button', { name: 'Favorites' });
  const count = page.getByTestId('history-count');
  const cards = page.getByTestId('history-grid').getByTestId('gen-card');

  await expect(count).toHaveText('128 generations · saved on this computer');
  await expect(cards).toHaveCount(12);
  await filter.getByRole('radio', { name: 'Images' }).click();
  await expect(cards).toHaveCount(4);
  await expect(count).toHaveText('4 generations · saved on this computer');
  await favorites.click();
  await expect(favorites).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(2);
  await filter.getByRole('radio', { name: 'Videos' }).click();
  await expect(favorites).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(1);
  await expect(count).toHaveText('1 generation · saved on this computer');
  await filter.getByRole('radio', { name: 'All' }).click();
  await expect(cards).toHaveCount(3);
  await favorites.click();
  await expect(favorites).toHaveAttribute('aria-pressed', 'false');
  await expect(cards).toHaveCount(12);
});
