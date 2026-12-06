import { expect, test, type Page } from '@playwright/test';

// R4: after approval the Edit with Claude section is replaced by a lock note and Generate videos unlocks.
// Copy from reference/scene-approved.html.
test.use({ viewport: { width: 1440, height: 1640 } });

const NOTE = 'Scene approved. Text, characters and looks are locked and cannot be changed.';
const FOOT = "Opens this scene's Shots node. Nothing is generated until you press Generate on a video card.";

async function expectApproved(page: Page): Promise<void> {
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  await expect(panel.locator('[data-scene="lock-note"]')).toHaveText(`Edit with Claude${NOTE}`);
  await expect(panel.getByRole('textbox')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Send' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  const generate = panel.getByRole('button', { name: 'Generate videos' });
  await expect(generate).toBeEnabled();
  await expect(generate).toHaveAttribute('data-variant', 'primary');
  await expect(panel).toContainText(FOOT);
  await expect(panel).not.toContainText('Generate videos unlocks after you approve this scene.');
}

test('R4 the approved screen shows the lock note and an enabled primary Generate videos', async ({ page }) => {
  await page.goto('/?fixture=scene-approved');
  await expect(page.getByRole('complementary', { name: 'Scene details' })).toContainText('S04 · The last ferry');
  await expectApproved(page);
});

test('R4 confirming approval replaces the edit section and unlocks Generate videos', async ({ page }) => {
  await page.goto('/?fixture=scene-review');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  await expect(panel.locator('[data-scene="edit"]')).toBeVisible();
  await panel.getByRole('button', { name: 'Approve scene' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Approve scene' }).click();
  await expect(panel.locator('[data-scene="edit"]')).toHaveCount(0);
  await expectApproved(page);
});
