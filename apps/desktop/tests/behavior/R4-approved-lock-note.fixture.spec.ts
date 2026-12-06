import { expect, test } from '@playwright/test';

// R4 on the live-seeded scene-approved (S2-T11b): the lock note replaces the Edit with Claude section and Generate videos is
// an enabled primary button. Copy from reference/scene-approved.html. Generate videos itself is wired in S2-T14.
test.use({ viewport: { width: 1440, height: 1640 } });

const NOTE = 'Scene approved. Text, characters and looks are locked and cannot be changed.';
const FOOT = "Opens this scene's Shots node. Nothing is generated until you press Generate on a video card.";

test('R4 live-seeded: the approved scene shows the lock note and an enabled primary Generate videos', async ({ page }) => {
  await page.goto('/?fixture=scene-approved&source=live');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  await expect(panel.locator('.k-inspector__title')).toContainText('S04 ·');
  await expect(panel.locator('.k-inspector__head .k-badge')).toHaveText('Approved');
  await expect(panel.locator('[data-scene="lock-note"]')).toHaveText(`Edit with Claude${NOTE}`);
  await expect(panel.getByRole('textbox')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Approve scene' })).toHaveCount(0);
  const generate = panel.getByRole('button', { name: 'Generate videos' });
  await expect(generate).toBeEnabled();
  await expect(generate).toHaveAttribute('data-variant', 'primary');
  await expect(panel).toContainText(FOOT);
  await expect(panel).not.toContainText('Generate videos unlocks after you approve this scene.');
});
