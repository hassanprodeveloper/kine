import { expect, test, type Page } from '@playwright/test';
import { menuItems } from './home-a';
import { openHomeLive } from './home-a-live';

// H5 on the live Home: tag menu First frame, Last frame, Reference, Remove, only as the model supports them, each frame
// used once, never in Image mode. The tiles come from Add (studio.attach on the stub engine).
async function add(page: Page, n: number): Promise<void> {
  for (let i = 0; i < n; i++) await page.locator('.k-ref--add').click();
  await expect(page.locator('.k-refs .k-ref:not(.k-ref--add)')).toHaveCount(n);
}
const tag = (page: Page, i: number) => page.locator('.k-ref:not(.k-ref--add) .k-ref__tag').nth(i);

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
  await expect(page.locator('.k-ref__tag', { hasText: 'First frame' })).toHaveCount(1);
});

test('H5 live: a model without Last frame support offers First frame only', async ({ page }) => {
  await openHomeLive(page);
  await page.getByTestId('model-chip').click();
  await page.getByRole('menuitem', { name: /Hailuo 02/ }).click();
  await add(page, 1);
  await tag(page, 0).click();
  await expect(menuItems(page, 'Tag')).toHaveText(['First frame', 'Reference', 'Remove']);
});

test('H5 live: the tag menu is never shown in Image mode', async ({ page }) => {
  await openHomeLive(page);
  await add(page, 1);
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  await tag(page, 0).click();
  await expect(page.getByRole('menu', { name: 'Tag' })).toHaveCount(0);
  await expect(tag(page, 0)).not.toHaveAttribute('role', 'button');
});
