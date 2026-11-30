import { expect, test, type Page } from '@playwright/test';

// O3 on the live-seeded setup (S6-T10): Skip for now is drawn on Welcome only; it shows Home without completing setup and the session
// keeps Home (`ui.setupSkipped`). The fixture mounts the setup alone, so Home is read from the store.
type Ui = { screen: string; setupSkipped: boolean };
type Store = { getState(): { ui: Ui; app: { settings: Record<string, unknown> | null } } };
const state = (page: Page) => page.evaluate(() => (window as unknown as { __kineStore: Store }).__kineStore.getState());

test('O3 Skip for now on Welcome shows Home and leaves setup unfinished', async ({ page }) => {
  await page.goto('/?fixture=setup-a1-welcome&source=live');
  // The fixture renders only after the seeded snapshot is in the store; the store starts on 'home' until then.
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
  const before = await state(page);
  expect(before.ui.screen).toBe('onboarding');
  await page.getByRole('button', { name: 'Skip for now' }).click();
  const after = await state(page);
  expect(after.ui).toMatchObject({ screen: 'home', setupSkipped: true });
  expect(after.app.settings?.['onboarding.completedAt']).toBeNull();
});

test('O3 Skip for now is on Welcome and on no other step', async ({ page }) => {
  await page.goto('/?fixture=setup-a1-welcome&source=live');
  await expect(page.getByRole('button', { name: 'Skip for now' })).toHaveCount(1);
  for (const name of ['setup-a2-claude-code', 'setup-a3-providers', 'setup-a4-storage', 'setup-a5-ready']) {
    await page.goto(`/?fixture=${name}&source=live`);
    await expect(page.locator('[data-setup-main]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Skip for now' })).toHaveCount(0);
  }
});
