import { expect, test } from '@playwright/test';

// G1: dialogs trap focus, close on Esc, return focus to the opener.
test('G1 Tab cycles inside the dialog, Esc closes it and focus returns to the opener', async ({ page }) => {
  await page.goto('/?fixture=ui-dialog');
  const opener = page.getByRole('button', { name: 'Approve scene' });
  await opener.focus();
  await page.keyboard.press('Enter');

  const dialog = page.getByRole('dialog', { name: 'Approve S05 · Night crossing?' });
  await expect(dialog).toBeVisible();
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  const approve = dialog.getByRole('button', { name: 'Approve scene' });
  await expect(cancel).toBeFocused();

  // Forward: Cancel → Approve → wraps to Cancel, never leaving the dialog.
  await page.keyboard.press('Tab');
  await expect(approve).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  // Backward: Cancel → wraps to Approve.
  await page.keyboard.press('Shift+Tab');
  await expect(approve).toBeFocused();
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test('G1 closing with a dialog button also returns focus to the opener', async ({ page }) => {
  await page.goto('/?fixture=ui-dialog');
  const opener = page.getByRole('button', { name: 'Approve scene' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Approve S05 · Night crossing?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});
