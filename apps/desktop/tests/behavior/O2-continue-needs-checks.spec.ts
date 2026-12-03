import { expect, test } from '@playwright/test';

// O2 on the live-seeded Claude Code step (S6-T11): Continue stays disabled, with the reason beside it, until Claude Code is installed
// and signed in. The seed for setup-a2 is "installed, signed out"; setup-a3 is signed in.
test('O2 signed out: Continue is disabled beside "Sign in to continue"', async ({ page }) => {
  await page.goto('/?fixture=setup-a2-claude-code&source=live');
  await expect(page.getByText('Claude Code is not signed in')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  await expect(page.getByTestId('continue-reason')).toHaveText('Sign in to continue');
  await expect(page.getByText('Claude Code is required. Kine uses it to draft ideas, scripts, scenes and shots.')).toBeVisible();
});

test('O2 installed and signed in: Continue is enabled and moves to Providers only when pressed', async ({ page }) => {
  await page.goto('/?fixture=setup-a3-providers&source=live');
  await page.getByRole('list', { name: 'Setup steps' }).getByRole('listitem').filter({ hasText: 'Claude Code' }).click();
  await expect(page.locator('[data-step="cli"]')).toBeVisible();
  const cont = page.getByRole('button', { name: 'Continue' });
  await expect(cont).toBeEnabled();
  await expect(page.getByTestId('continue-reason')).toHaveCount(0);
  // No auto-advance: the step is still here after a pause.
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-step="cli"]')).toBeVisible();
  await cont.click();
  await expect(page.locator('[data-step="providers"]')).toBeVisible();
});
