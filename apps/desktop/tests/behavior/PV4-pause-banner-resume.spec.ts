import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });
type Cmd = { type: string; payload: unknown };
const cmds = (page: Page, type: string) => page.evaluate((t) => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === t), type);

// PV4: a paused provider shows one app-wide banner that names it; Resume calls provider.resume once.
test('PV4 the banner names the provider and Resume calls provider.resume once', async ({ page }) => {
  await page.goto('/?fixture=providers-list&source=live');
  const banner = page.locator('[data-shell="banner"]');
  await expect(banner).toHaveCount(1);
  await expect(banner).toContainText('Kling is paused: out of credits. 3 jobs are waiting.');
  await banner.getByRole('button', { name: 'Resume' }).click();
  await expect.poll(async () => (await cmds(page, 'provider.resume')).length).toBe(1);
  expect((await cmds(page, 'provider.resume'))[0]?.payload).toEqual({ provider: 'kling' });
});
