import { expect, test } from '@playwright/test';
import { launchApp, openNewProject } from './live-app';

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
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'false');
    await expect(tabs.first().getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('complementary', { name: 'Outline' })).toBeVisible();
    await page.getByRole('button', { name: 'Close G6 Film' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as StoreWin).__kineStore.getState().ui.screen)).toBe('home');
    await expect(page.getByRole('tab', { name: 'G6 Film' })).toHaveCount(0);
    // On Home: Home is active and is the only tab.
    await expect(tabs).toHaveCount(1);
    await expect(tabs.first()).toHaveText('Home');
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  } finally {
    await live.close();
  }
});
