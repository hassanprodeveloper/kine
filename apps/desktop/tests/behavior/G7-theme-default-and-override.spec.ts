import { expect, test } from '@playwright/test';

// G7: theme defaults to the OS setting; the user's override is stored.
test('G7 follows the OS, a stored override wins and survives a reload, both themes render', async ({ page }) => {
  const theme = () => page.evaluate(() => document.documentElement.dataset['theme']);
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/?fixture=shell-home');
  await page.evaluate(() => localStorage.removeItem('kine.theme'));
  await page.reload();
  expect(await theme()).toBe('light');
  expect(await bg()).toBe('rgb(250, 249, 247)');
  // Live OS change while the app runs (no reload): the matchMedia listener re-applies the theme.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(theme).toBe('dark');
  expect(await bg()).toBe('rgb(18, 18, 18)');
  await page.evaluate(() => localStorage.setItem('kine.theme', 'light'));
  await page.reload();
  expect(await theme()).toBe('light');
  await page.evaluate(() => localStorage.removeItem('kine.theme'));
});
