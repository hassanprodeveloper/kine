import { expect, test } from '@playwright/test';
import { launchApp, openNewProject } from './live-app';

// G6: Home tab cannot be closed; every project is a closable tab.
test('G6 Home has no close control; each project tab closes', async ({ page }) => {
  await page.goto('/?fixture=shell-home');
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveText(['Home', 'Card Film', 'The Last Ferry']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.first().getByRole('button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close Card Film' }).click();
  await expect(tabs).toHaveText(['Home', 'The Last Ferry']);
  // Keyboard: focus the close control and press Enter.
  await page.getByRole('button', { name: 'Close The Last Ferry' }).focus();
  await page.keyboard.press('Enter');
  await expect(tabs).toHaveText(['Home']);
});

type StoreWin = { __kineStore: { getState(): { ui: { screen: string } } } };

// G6 on the live app (Electron, the built app in out/; `KINE_TEST_MODE=1 pnpm build` first): the project screen's
// title bar shows Home without a close control and the open project as a closable tab; closing it goes Home.
test('G6 live: the project tab closes; Home has no close control', async () => {
  const live = await launchApp();
  try {
    const { page } = live;
    await openNewProject(page, 'G6 Film');
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveText(['Home', 'G6 Film']);
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
    // Active state (S2-T10b): the project tab carries k-tab--active and Home does not.
    await expect(tabs.last()).toHaveClass(/\bk-tab--active\b/);
    await expect(tabs.first()).not.toHaveClass(/\bk-tab--active\b/);
    await expect(tabs.first().getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('complementary', { name: 'Outline' })).toBeVisible();
    await page.getByRole('button', { name: 'Close G6 Film' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as StoreWin).__kineStore.getState().ui.screen)).toBe('home');
    await expect(page.getByRole('tab', { name: 'G6 Film' })).toHaveCount(0);
    // On Home: Home is active and is the only tab.
    await expect(tabs).toHaveCount(1);
    await expect(tabs.first()).toHaveText('Home');
    await expect(tabs.first()).toHaveClass(/\bk-tab--active\b/);
  } finally {
    await live.close();
  }
});
