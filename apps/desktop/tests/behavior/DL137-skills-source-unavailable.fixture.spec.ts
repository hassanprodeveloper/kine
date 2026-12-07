import { expect, test } from '@playwright/test';

// DL-137 (4), 18 §6 "Access": an unavailable Claude Code folder shows a note, no rows, and no prompt.
test.use({ viewport: { width: 1440, height: 900 } });

test('DL137 unavailable source shows the note and no rows', async ({ page }) => {
  await page.goto('/?fixture=skills-from-claude-unavailable&source=live');
  await expect(page.getByText('Claude Code skills folder is not available. Kine skips it and does not ask for access.')).toBeVisible();
  await expect(page.getByRole('grid', { name: 'From Claude Code' })).toHaveCount(0);
  await expect(page.locator('[data-claude-skill]')).toHaveCount(0);
});
