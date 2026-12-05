import { expect, test } from '@playwright/test';

// O1 on the live-seeded setup (S6-T10): setup shows in a full window with the title bar and no tabs; Welcome has no left panel, and from
// step 1 on the left panel "Set up Kine" carries the stepper (Claude Code, Providers, Ready).
test('O1 Welcome fills the window under a title bar with no tabs and no left panel', async ({ page }) => {
  await page.goto('/?fixture=setup-a1-welcome&source=live');
  await expect(page.locator('[data-shell="titlebar"]')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(page.getByText('Make a film from a script')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Setup steps' })).toHaveCount(0);
  const box = await page.locator('[data-screen="onboarding"]').boundingBox();
  expect(box?.width).toBe(1440);
  expect(box?.height).toBe(900);
});

test('O1 Get started opens step 1 with the left panel and the four-step stepper', async ({ page }) => {
  await page.goto('/?fixture=setup-a1-welcome&source=live');
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page.getByText('Set up Kine')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Setup steps' }).getByRole('listitem')).toHaveText(['1Claude Code', '2Providers', '3Ready']);
  await expect(page.getByText('You can leave and finish later in Settings, under Setup checklist.')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
});
