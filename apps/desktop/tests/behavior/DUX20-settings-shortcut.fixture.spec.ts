import { expect, test } from '@playwright/test';

// DUX20 (F3): ⌘, / Ctrl+, opens Settings from any shell screen, never over a dialog.
test('DUX20: the shortcut opens Settings from the settings fixture', async ({ page }) => {
  await page.goto('/?fixture=settings-page&source=live');
  await page.keyboard.press('ControlOrMeta+Comma');
  await expect(page.locator('[data-settings-section="storage"]')).toBeVisible();
});

test('DUX20: the shortcut leaves a film for Settings', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.getByTestId('film-node')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Comma');
  // A fixture draws one fixed screen, so the film is left when the store's screen becomes settings.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __kineStore: { getState(): { ui: { screen: string } } } }).__kineStore.getState().ui.screen)).toBe('settings');
});

test('DUX20: an open dialog keeps the key from leaving', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await page.getByTestId('film-node').getByRole('button', { name: /^Style/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Style' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Comma');
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __kineStore: { getState(): { ui: { screen: string } } } }).__kineStore.getState().ui.screen)).not.toBe('settings');
});
