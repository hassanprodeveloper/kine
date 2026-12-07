import { expect, test } from '@playwright/test';

// DUX20 (F3): ⌘, / Ctrl+, opens Settings from any shell screen, never over a dialog.
test('DUX20: the shortcut opens Settings from Home', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  await expect(page.getByRole('textbox', { name: 'Prompt' })).toBeVisible({ timeout: 15_000 });
  // A fixture draws one fixed screen, so Settings opening shows as the store's screen changing.
  const screen = () => page.evaluate(() => (window as unknown as { __kineStore: { getState(): { ui: { screen: string } } } }).__kineStore.getState().ui.screen);
  expect(await screen()).not.toBe('settings');
  await page.keyboard.press('ControlOrMeta+Comma');
  await expect.poll(screen).toBe('settings');
});

test('DUX20: the shortcut leaves a film for Settings', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.getByTestId('film-node')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Comma');
  // A fixture draws one fixed screen, so the film is left when the store's screen becomes settings.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __kineStore: { getState(): { ui: { screen: string } } } }).__kineStore.getState().ui.screen)).toBe('settings');
});

test('DUX20: an open dialog keeps the key from leaving', async ({ page }) => {
  await page.goto('/?fixture=canvas-film-settings&source=live');
  await page.getByTestId('film-settings-node').getByRole('button', { name: /^Style/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Style' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Comma');
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __kineStore: { getState(): { ui: { screen: string } } } }).__kineStore.getState().ui.screen)).not.toBe('settings');
});
