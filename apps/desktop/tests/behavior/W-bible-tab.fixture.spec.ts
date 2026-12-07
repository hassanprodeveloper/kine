import { expect, test } from '@playwright/test';

// W-bible-tab (U7-T07, G1): the scene panel's Bible tab by keyboard on the live-seeded scene-review. Write by hand opens the form,
// Space toggles a present character, Cancel closes it; no command is sent (the stub port records them in __kineFixtureCommands).
test.use({ viewport: { width: 1440, height: 1640 } });

test('W-bible-tab: Write by hand, toggle a present character with Space, Cancel; nothing is sent', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  const tab = panel.getByRole('tab', { name: 'Bible' });
  await tab.focus();
  await page.keyboard.press('Enter');
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  const byHand = panel.getByRole('button', { name: 'Write by hand' });
  await expect(byHand).toBeVisible();
  await byHand.focus();
  await page.keyboard.press('Enter');
  const group = panel.getByRole('toolbar', { name: 'Present in this scene' }).or(panel.getByRole('group', { name: 'Present in this scene' }));
  await expect(group).toBeVisible();
  const first = group.getByRole('button').first();
  await first.focus();
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Space');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('button', { name: 'Cancel' }).focus();
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('button', { name: 'Write by hand' })).toBeVisible();
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string }[] }).__kineFixtureCommands);
  expect(sent.filter((c) => c.type !== 'shot.preflight')).toEqual([]);
});
