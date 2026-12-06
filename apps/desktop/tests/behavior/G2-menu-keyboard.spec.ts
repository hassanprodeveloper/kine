import { expect, test, type Page } from '@playwright/test';
import { openHomeA } from './home-a';
import { openMenu } from './helpers/kit';

const refTag = (page: Page, id: string) => page.locator(`[data-ref="${id}"]`).getByRole('button', { name: /^(First frame|Last frame|Reference)$/ });

// G2: menus open on click, support arrow keys, Enter selects, Esc closes. The model picker is covered by G2-model-menu.spec.ts (U11-T02).
test('G2 tag menu: click opens, arrows move, Enter selects, Esc closes', async ({ page }) => {
  await openHomeA(page);
  const menu = await openMenu(page, refTag(page, 'r4'), 'Tag');
  await expect(page.getByRole('menuitemradio', { name: 'Reference' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitemradio', { name: 'Last frame' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(refTag(page, 'r4')).toHaveText('Last frame');

  // pickMenuItem: choose by click as well
  await openMenu(page, refTag(page, 'r4'), 'Tag');
  await menu.getByRole('menuitemradio', { name: 'Reference' }).click();
  await expect(menu).toHaveCount(0);
  await expect(refTag(page, 'r4')).toHaveText('Reference');

  await openMenu(page, refTag(page, 'r4'), 'Tag');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  // Focus returns to the tile (the grid row that holds the tag) in the strip.
  await expect(page.locator('[data-ref="r4"]')).toBeFocused();
});
