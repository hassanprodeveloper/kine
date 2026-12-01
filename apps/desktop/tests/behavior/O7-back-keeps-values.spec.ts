import { expect, test } from '@playwright/test';

// O7 on the live-seeded setup (S6-T10): what was typed is kept when the user goes back and returns (state is held by the screen),
// completed steps reopen and upcoming ones do not, and a step change is instant (no transition on the step area).
test('O7 a key draft typed on Providers survives leaving and coming back', async ({ page }) => {
  await page.goto('/?fixture=setup-a3-providers&source=live');
  const key = page.getByLabel('Kling key', { exact: true });
  await key.fill('draft-key-1234');
  const steps = page.getByRole('list', { name: 'Setup steps' });
  await steps.getByRole('listitem').filter({ hasText: 'Claude Code' }).click();
  await expect(page.locator('[data-step="providers"]')).toHaveCount(0);
  // The Claude Code check passes in the seed; nothing auto-advances (A-21), so Continue moves on to Providers.
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-step="providers"]')).toBeVisible();
  await expect(page.getByLabel('Kling key', { exact: true })).toHaveValue('draft-key-1234');
});

test('O7 upcoming steps are not clickable and a step change is instant', async ({ page }) => {
  await page.goto('/?fixture=setup-a3-providers&source=live');
  const steps = page.getByRole('list', { name: 'Setup steps' });
  await expect(steps.getByRole('listitem').filter({ hasText: 'Storage' })).toHaveAttribute('aria-disabled', 'true');
  await steps.getByRole('listitem').filter({ hasText: 'Storage' }).click({ force: true });
  await expect(page.locator('[data-step="storage"]')).toHaveCount(0);
  const motion = await page.locator('[data-setup-main]').evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.transitionDuration, s.animationName];
  });
  expect(motion).toEqual(['0s', 'none']);
});
