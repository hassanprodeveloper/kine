import { expect, test, type Page } from '@playwright/test';
import { openHomeLive } from './home-a-live';

// H5 on the live Home: tag menu First frame, Last frame, Reference, Remove, only as the model supports them, each frame
// used once, never in Image mode. The tiles come from Add (studio.attach on the stub engine).
async function add(page: Page, n: number): Promise<void> {
  for (let i = 0; i < n; i++) await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('grid', { name: 'References' }).getByRole('row')).toHaveCount(n);
}
const tag = (page: Page, i: number) => page.getByRole('grid', { name: 'References' }).getByRole('row').nth(i).getByRole('button', { name: TAG_NAME });
// A single-select menu reports its items as menuitemradio; Remove too.
const menuItems = (page: Page, name: string) => page.getByRole('menu', { name }).locator('[role^="menuitem"]');
const TAG_NAME = /^(First frame|Last frame|Reference)$/;

test('H5 live: a model with both frames lists every tag and choosing a frame tag again moves it', async ({ page }) => {
  await openHomeLive(page);
  await add(page, 2);
  await tag(page, 0).click();
  await expect(menuItems(page, 'Tag')).toHaveText(['First frame', 'Last frame', 'Reference', 'Remove']);
  await menuItems(page, 'Tag').filter({ hasText: 'First frame' }).click();
  await expect(page.getByRole('menu', { name: 'Tag' })).toHaveCount(0);
  await expect(tag(page, 0)).toHaveText('First frame');
  await tag(page, 1).click();
  await menuItems(page, 'Tag').filter({ hasText: 'First frame' }).click();
  await expect(tag(page, 1)).toHaveText('First frame');
  await expect(tag(page, 0)).toHaveText('Reference');
  await expect(page.getByRole('grid', { name: 'References' }).getByText('First frame', { exact: true })).toHaveCount(1);
});

test('H5 live: a model without Last frame support offers First frame only', async ({ page }) => {
  await openHomeLive(page);
  await page.getByTestId('model-chip').click();
  await page.getByRole('menuitemradio', { name: /Hailuo 02/ }).click();
  await add(page, 1);
  await tag(page, 0).click();
  await expect(menuItems(page, 'Tag')).toHaveText(['First frame', 'Reference', 'Remove']);
});

test('H5 live: the tag menu is never shown in Image mode', async ({ page }) => {
  await openHomeLive(page);
  await add(page, 1);
  await page.getByRole('radio', { name: 'Image', exact: true }).click();
  await expect(page.getByRole('menu', { name: 'Tag' })).toHaveCount(0);
  await expect(tag(page, 0)).toHaveCount(0);
});
