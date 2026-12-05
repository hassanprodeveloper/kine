import { expect, test } from '@playwright/test';

// R6: before approval Generate videos is locked and the reason is shown beside it (reference/scene-review.html).
test.use({ viewport: { width: 1440, height: 1640 } });

const REASON = 'Generate videos unlocks after you approve this scene.';

test('R6 Generate videos is disabled before approval with the reason right under it', async ({ page }) => {
  await page.goto('/?fixture=scene-review');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  const generate = panel.getByRole('button', { name: 'Generate videos' });
  await expect(generate).toBeDisabled();
  await expect(generate).toHaveAccessibleDescription(new RegExp(`^${REASON.replace(/[.]/g, '\\.')}`));
  const reason = panel.getByText(REASON);
  await expect(reason).toBeVisible();
  // Beside it: the reason sits directly under the Approve scene / Generate videos row (8px footer gap).
  const g = await generate.boundingBox();
  const r = await reason.boundingBox();
  if (g === null || r === null) throw new Error('missing box');
  expect(r.y).toBeGreaterThanOrEqual(g.y + g.height);
  expect(r.y - (g.y + g.height)).toBeLessThanOrEqual(16);
});
