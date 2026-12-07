import { expect, test } from '@playwright/test';

// G2/DUX4 (U3-T04): the sequence menu on the live-seeded Scenes node. Enter opens the menu, Enter on "Split here" opens the
// popover with the field focused, Escape closes it and focus returns to the menu trigger. The fixture has scene menus only
// (no sequence heading, one sequence), so Rename and "Move to…" are not reachable here (plan gap in the U3-T04 report).
test('G2 sequence menu: Escape closes the popover and returns focus to the trigger', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const trigger = page.getByRole('button', { name: 'Scene sequence menu' }).first();
  await expect(trigger).toBeAttached({ timeout: 15_000 });
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu', { name: 'Scene sequence menu' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Split here' }).press('Enter');
  const field = page.getByRole('textbox', { name: 'Sequence title' });
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Split here' })).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
