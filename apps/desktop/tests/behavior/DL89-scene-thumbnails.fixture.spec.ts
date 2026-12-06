import { expect, test } from '@playwright/test';

// DL-89 (headless, live-seeded `elements-sarah`, scene S03 open): Sarah's row shows her ready sheet though it is not locked, a
// character with no sheet shows the placeholder, and pressing Sarah's row opens her Element panel.
test.use({ viewport: { width: 1480, height: 1700 } });

test('DL89 scene panel rows show the subject sheet or the "No sheet" placeholder; pressing Sarah opens her Element panel', async ({ page }) => {
  await page.goto('/?fixture=elements-sarah&source=live');
  const scene = page.getByRole('complementary', { name: 'Scene details' });
  const rows = scene.getByTestId('scene-asset-row');
  await expect(rows.filter({ hasText: 'Sarah' })).toBeVisible({ timeout: 15_000 });
  const sarah = rows.filter({ hasText: 'Sarah' });
  await expect(sarah.getByTestId('scene-asset-thumb').locator('img')).toBeVisible();
  await expect(sarah).toContainText('Variant 2');
  await expect(sarah).not.toContainText('Locked');
  const ben = rows.filter({ hasText: 'Ben' });
  await expect(ben.getByTestId('scene-asset-empty')).toContainText('No sheet');
  await sarah.click();
  const panel = page.getByRole('complementary', { name: 'Element details' });
  await expect(panel.locator('[data-panel="title"]')).toHaveText('Sarah');
});
