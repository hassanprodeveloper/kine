import { expect, test } from '@playwright/test';

// G1: the detail overlay traps focus, closes on Esc and returns focus to the card that opened it.
test.use({ viewport: { width: 3528, height: 1560 } });

test('G1 Esc closes the overlay and focus returns to the card', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const card = page.locator('[data-testid="generation-card"]:not([data-state="none"])').filter({ hasText: 'SH01' }).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: /^Take( \d+)? detail$/ });
  await expect(dialog).toBeVisible();
  await expect(dialog).toBeFocused();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(card).toBeFocused();
});
