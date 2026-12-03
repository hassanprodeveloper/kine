import { expect, test } from '@playwright/test';

// W20 on the live-seeded screens (S2-T14): Generate videos is disabled before approval with its note (scene-review, R6),
// primary in the panel after approval, and drawn on the approved row that has no Shots node.
test.use({ viewport: { width: 1440, height: 1640 } });

test('W20 live-seeded: disabled before approval with the note', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  await expect(panel.getByRole('button', { name: 'Generate videos' })).toBeDisabled();
  await expect(panel).toContainText('Generate videos unlocks after you approve this scene.');
});

test('W20 live-seeded: after approval it is primary in the panel and on the approved row without a Shots node', async ({ page }) => {
  await page.goto('/?fixture=scene-approved&source=live');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  await expect(panel.getByRole('button', { name: 'Generate videos' })).toHaveClass('k-btn k-btn--primary');
  const rows = page.getByTestId('scenes-node').getByTestId('scene-row');
  await expect(rows.filter({ has: page.getByRole('button', { name: 'Generate videos' }) })).toHaveCount(1);
  await expect(rows.nth(3).locator('button.k-btn', { hasText: 'Generate videos' })).toBeVisible();
});
