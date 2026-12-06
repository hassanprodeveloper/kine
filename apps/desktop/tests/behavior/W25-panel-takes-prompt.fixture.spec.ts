import { expect, test } from '@playwright/test';

// The shot details panel: Re-roll and Compare are hidden, and a prompt is a small scrolling
// box with an icon button that previews it whole in a dialog (Prompt and Next prompt alike).
test.use({ viewport: { width: 3528, height: 1560 } });

test('The Takes section, Re-roll, Compare and Move left/right are hidden for now (PLAN Open items)', async ({ page }) => {
  await page.goto('/?fixture=compare-takes&source=live');
  const card = page.locator('[data-testid="generation-card"][data-card-state="ready"]').filter({ hasText: 'SH02' }).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click({ position: { x: 20, y: 10 } });
  const panel = page.getByRole('complementary', { name: 'Inspector' });
  await expect(panel.getByText('Takes', { exact: true })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Move left' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Move right' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Re-roll' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Compare' })).toHaveCount(0);
});

test('a prompt is a small scrolling box; the icon button previews it in a dialog', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await page.locator('[data-card-state="ready"]').first().click({ position: { x: 20, y: 10 } });
  const panel = page.getByRole('complementary', { name: 'Inspector' });
  const box = panel.getByTestId('prompt-box').first();
  await expect(box).toBeVisible();
  expect((await box.boundingBox())!.height).toBeLessThanOrEqual(100);
  await expect(box).toHaveCSS('overflow-y', 'auto');
  const preview = panel.getByRole('button', { name: /^Preview/ }).first();
  await preview.click();
  const dialog = page.getByTestId('prompt-preview');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
