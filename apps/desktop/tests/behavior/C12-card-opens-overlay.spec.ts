import { expect, test } from '@playwright/test';

// C12 on the live-seeded canvas-full-pipeline: clicking a video card opens the take detail overlay; Esc closes it.
test.use({ viewport: { width: 3528, height: 1560 } });

test('C12 clicking a video card opens the detail overlay and Esc closes it', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const card = page.locator('[data-testid="generation-card"]:not([data-card-state="waiting"])').filter({ hasText: 'SH01' }).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.dblclick({ position: { x: 20, y: 20 } }); // opens as today: double click (Enter by key)
  const dialog = page.getByRole('dialog', { name: /^Take( \d+)? detail$/ });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('role', 'dialog');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
