import { expect, test, type Page } from '@playwright/test';

// DL-90 (live-seeded fixture): no Outline/Assets switch, no Redo, the toolbar sits beside the minimap,
// the right toggle shows only with a selection.
async function ready(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
}

test('the Outline aside has no Assets tab and the toolbar has Fit, Tidy up, Undo and Redo (A-V17-5)', async ({ page }) => {
  await ready(page);
  await expect(page.getByRole('button', { name: 'Assets', exact: true })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Outline' }).getByText('Pipeline')).toBeVisible();
  const tools = page.getByRole('toolbar', { name: 'Canvas tools' }).getByRole('button');
  await expect(tools).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toHaveCount(1);
});

test('the toolbar sits 12 px right of the minimap, bottom-aligned', async ({ page }) => {
  await ready(page);
  const mm = (await page.getByLabel('Canvas overview', { exact: true }).boundingBox())!;
  const tb = (await page.getByRole('toolbar', { name: 'Canvas tools' }).boundingBox())!;
  expect(Math.round(tb.x - (mm.x + mm.width))).toBe(12);
  expect(Math.round(tb.y + tb.height)).toBe(Math.round(mm.y + mm.height));
});

test('the right toggle is absent with no selection and present after selecting a node', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?fixture=scene-review&source=live');
  await expect(page.getByRole('complementary', { name: 'Scene details' })).toBeVisible({ timeout: 15_000 });
  const toggle = page.getByRole('button', { name: /^(Hide|Show) panel$/ });
  await expect(toggle).toHaveCount(1);
  // Closing the scene panel clears the selection (`select(null)`).
  await page.getByRole('complementary', { name: 'Scene details' }).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Scene details' })).toHaveCount(0);
  await expect(toggle).toHaveCount(0);
  await page.getByRole('complementary', { name: 'Outline' }).getByText('Script', { exact: true }).click();
  await expect(toggle).toHaveCount(1);
});
