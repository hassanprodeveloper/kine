import { expect, test, type Page } from '@playwright/test';

// DUX2 + DUX3 (A-U6-4, A-U6-T06-1): Style is dirty once an axis is typed; Credits is clean until an entry form opens.
const backdrop = (page: Page) => page.locator('.react-aria-ModalOverlay');
const film = (page: Page) => page.getByTestId('film-settings-node');
const open = async (page: Page, button: string, dialogName: string) => {
  await page.goto('/?fixture=canvas-film-settings&source=live');
  await film(page).getByRole('button', { name: new RegExp(`^${button}`) }).first().click();
  const dialog = page.getByRole('dialog', { name: dialogName });
  await expect(dialog).toBeVisible();
  return dialog;
};

test('DUX2/DUX3 Style: arrows and Space select a test image, a typed axis keeps it open on backdrop click, Escape closes', async ({ page }) => {
  const dialog = await open(page, 'Style', 'Style');
  const grid = dialog.getByRole('grid', { name: 'Test image' });
  const items = grid.getByRole('row');
  await items.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(items.nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect(items.first()).toHaveAttribute('aria-selected', 'true');
  await dialog.getByLabel('Lens').fill('50mm');
  await backdrop(page).click({ position: { x: 4, y: 60 } });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('DUX2 Credits: clean closes on a backdrop click; an open entry form keeps it open', async ({ page }) => {
  let dialog = await open(page, 'Credits', 'Credits and rights');
  await backdrop(page).click({ position: { x: 4, y: 60 } });
  await expect(dialog).toBeHidden();
  dialog = await open(page, 'Credits', 'Credits and rights');
  await dialog.getByRole('button', { name: 'Add entry' }).click();
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await backdrop(page).click({ position: { x: 4, y: 60 } });
  await expect(dialog).toBeVisible();
});
