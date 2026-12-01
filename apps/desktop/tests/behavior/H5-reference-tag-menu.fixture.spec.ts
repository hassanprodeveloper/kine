import { expect, test } from '@playwright/test';
import { menuItems, openHomeA, refTag } from './home-a';

// H5: tag menu First frame, Last frame, Reference, Remove. First and Last only if the model supports them, each used
// once (choosing it again moves the tag). Never shown in Image mode.
test('H5 tag menu lists every tag for a model with both frames and moves a frame tag chosen again', async ({ page }) => {
  await openHomeA(page);
  await refTag(page, 'r3').click();
  await expect(menuItems(page, 'Tag')).toHaveText(['First frame', 'Last frame', 'Reference', 'Remove']);
  await menuItems(page, 'Tag').filter({ hasText: 'First frame' }).click();
  await expect(page.getByRole('menu', { name: 'Tag' })).toHaveCount(0);
  await expect(refTag(page, 'r3')).toHaveText('First frame');
  await expect(refTag(page, 'r1')).toHaveText('Reference');
  await expect(page.locator('.k-ref__tag', { hasText: 'First frame' })).toHaveCount(1);
  await expect(page.locator('.k-ref__tag', { hasText: 'Last frame' })).toHaveCount(1);
});

test('H5 a model without Last frame support offers First frame only', async ({ page }) => {
  await openHomeA(page);
  await page.getByTestId('model-chip').click();
  await page.getByRole('menuitem', { name: /Hailuo 02/ }).click();
  await refTag(page, 'r3').click();
  await expect(menuItems(page, 'Tag')).toHaveText(['First frame', 'Reference', 'Remove']);
});

test('H5 the tag menu is never shown in Image mode', async ({ page }) => {
  await openHomeA(page);
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  await refTag(page, 'r3').click();
  await expect(page.getByRole('menu', { name: 'Tag' })).toHaveCount(0);
  await expect(refTag(page, 'r3')).not.toHaveAttribute('role', 'button');
});
