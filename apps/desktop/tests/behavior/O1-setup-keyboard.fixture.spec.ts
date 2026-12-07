import { expect, test, type Page } from '@playwright/test';

// O1 / F4 (U2-T04): the setup flow runs by keyboard alone; each step opens with focus on its primary action (A-U2-T04-1).
const commands = (page: Page): Promise<{ type: string; payload: unknown }[]> =>
  page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string; payload: unknown }[] }).__kineFixtureCommands);

test('O1 keyboard: Welcome focuses Get started, Enter opens Claude Code with focus on Check again', async ({ page }) => {
  await page.goto('/?fixture=setup-a1-welcome&source=live');
  await expect(page.getByRole('button', { name: 'Get started' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-step="cli"]')).toBeVisible();
  await expect(page.getByRole('button', { name: /Check again/ }).first()).toBeFocused();
  // Nothing is done yet, so the stepper has no "Claude Code" button.
  await expect(page.getByRole('list', { name: 'Setup steps' }).getByRole('button', { name: 'Claude Code' })).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Back' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: /Check again/ }).first()).toBeFocused();
});

test('O1 keyboard: Providers focuses Continue; typing a key and Enter tests it; the draft survives the Claude Code round trip', async ({ page }) => {
  await page.goto('/?fixture=setup-a3-providers&source=live');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeFocused();
  const kling = page.getByLabel('Kling key', { exact: true });
  for (let i = 0; i < 12 && !(await kling.evaluate((n) => n === document.activeElement)); i++) await page.keyboard.press('Shift+Tab');
  await expect(kling).toBeFocused();
  await page.keyboard.type('draft-key-1234');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await commands(page)).filter((c) => c.type === 'provider.testAndSave')).toHaveLength(1);
  // A tested key is sent and cleared from the field (O5); a fresh draft typed after it is what Back keeps (O7, A-U2-T04-2).
  await expect(kling).toHaveValue('');
  await page.keyboard.type('draft-key-5678');
  const step = page.getByRole('list', { name: 'Setup steps' }).getByRole('button', { name: 'Claude Code' });
  for (let i = 0; i < 12 && !(await step.evaluate((n) => n === document.activeElement)); i++) await page.keyboard.press('Shift+Tab');
  await expect(step).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-step="cli"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Kling key', { exact: true })).toHaveValue('draft-key-5678');
});

// U2-T06: Ready focuses Open Kine once the step settles; a cold open shows no ring, a key-reached step does.
test('O1 focus: Ready focuses Open Kine, not Add a provider', async ({ page }) => {
  await page.goto('/?fixture=setup-a5-ready&source=live');
  await expect(page.getByRole('button', { name: 'Open Kine' })).toBeFocused();
});

test('O1 focus: a cold open focuses Get started without the focus ring', async ({ page }) => {
  await page.goto('/?fixture=setup-a1-welcome&source=live');
  const b = page.getByRole('button', { name: 'Get started' });
  await expect(b).toBeFocused();
  await expect(b).not.toHaveAttribute('data-focus-visible', /.*/);
});

test('O1 focus: Enter on Get started shows the ring on Check again', async ({ page }) => {
  await page.goto('/?fixture=setup-a1-welcome&source=live');
  await expect(page.getByRole('button', { name: 'Get started' })).toBeFocused();
  await page.keyboard.press('Enter');
  const b = page.getByRole('button', { name: /Check again/ }).first();
  await expect(b).toBeFocused();
  await expect(b).toHaveAttribute('data-focus-visible', 'true');
});
