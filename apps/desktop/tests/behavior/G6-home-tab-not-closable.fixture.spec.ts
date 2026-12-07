import { expect, test } from '@playwright/test';

type StoreWin = { __kineStore: { getState(): { ui: { screen: string } } } };

// G6 on the live-seeded project screen (port of the app-launching test in G6-home-tab-not-closable.app.spec.ts): Home
// has no close control, the open project is the active, closable tab, and closing it goes Home. The "Home is the only
// tab, active" step is the second test (live Home, S5-T11a).
test('G6 live-seeded: the project tab closes; Home has no close control', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveText(['Home', 'The Last Ferry']);
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'false');
  await expect(tabs.first().getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Outline' })).toBeVisible();
  await page.getByRole('button', { name: 'Close The Last Ferry' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as StoreWin).__kineStore.getState().ui.screen)).toBe('home');
});

test('G6 tab strip: ArrowRight from Home moves focus to the film tab', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const tabs = page.getByRole('tab');
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.last()).toBeFocused();
});

test('G6 live Home: Home is the only tab, active, with no close control', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveText(['Home']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.first().getByRole('button')).toHaveCount(0);
  await expect(page.locator('[data-shell="sidebar"]').getByRole('row', { name: /The Last Ferry/ })).toBeVisible();
});
