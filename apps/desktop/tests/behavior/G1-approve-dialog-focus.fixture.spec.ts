import { expect, test } from '@playwright/test';

// G1 on the live-seeded scene-review (S2-T11b): the approve dialog traps Tab, closes on Esc and returns focus to the
// panel's Approve scene button; Esc cancels, so nothing is sent and the scene stays not approved.
test.use({ viewport: { width: 1440, height: 1640 } });

test('G1 live-seeded: the approve dialog traps Tab, closes on Esc and returns focus to Approve scene', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  const opener = panel.getByRole('button', { name: 'Approve scene' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();

  const inDialog = () => page.evaluate(() => document.activeElement?.closest('[role="alertdialog"]') != null);
  expect(await inDialog()).toBe(true);
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Approve scene' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    expect(await inDialog()).toBe(true);
  }
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await inDialog()).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(panel.locator('.k-inspector__head .k-badge')).toHaveText('Not approved');
  // Only the read-only `shot.preflight` each shot card runs on mount (V17-T16) may have been sent; no user command.
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string }[] }).__kineFixtureCommands.map((c) => c.type));
  expect(sent.filter((t) => t !== 'shot.preflight')).toEqual([]);
});
