import { expect, test } from '@playwright/test';

// DUX2 (A-U3-T05-1): New film is clean until a value changes; a backdrop click closes it clean, leaves it open once dirty; Cancel always closes.
const backdrop = (page: import('@playwright/test').Page) => page.locator('.react-aria-ModalOverlay');
const open = async (page: import('@playwright/test').Page) => {
  await page.goto('/?fixture=home-a-history&source=live');
  await page.locator('[data-shell="sidebar"]').getByRole('button', { name: 'New film' }).click();
  const dialog = page.getByRole('dialog', { name: 'New film' });
  await expect(dialog).toBeVisible();
  return dialog;
};

test('DUX2 New film: a clean dialog closes on a backdrop click', async ({ page }) => {
  const dialog = await open(page);
  await backdrop(page).click({ position: { x: 4, y: 60 } });
  await expect(dialog).toBeHidden();
});

test('DUX2 New film: a typed name keeps it open on a backdrop click; Cancel closes it', async ({ page }) => {
  const dialog = await open(page);
  await expect(dialog.getByLabel('Film name')).toBeFocused();
  await dialog.getByLabel('Film name').fill('Harbor Light');
  await backdrop(page).click({ position: { x: 4, y: 60 } });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
});
