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

test('DUX3 New film keyboard: focus in Film name, arrows in a single-select group, Space toggles tone, Enter expands, Escape returns focus', async ({ page }) => {
  const dialog = await open(page);
  const name = dialog.getByLabel('Film name');
  await expect(name).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByLabel('Description (optional)')).toBeFocused();
  await dialog.getByRole('radiogroup', { name: 'Film type' }).getByRole('radio').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.locator('[data-type="romance"]')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(dialog.locator('[data-type="romance"]')).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', { name: 'More options' }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button', { name: 'More options' })).toHaveAttribute('aria-expanded', 'true');
  const tone = dialog.locator('[aria-label="Tone"]').getByRole('button', { name: 'Calm' });
  await tone.focus();
  await page.keyboard.press('Space');
  await expect(tone).toHaveAttribute('aria-pressed', 'true');
  await name.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-shell="sidebar"]').getByRole('button', { name: 'New film' })).toBeFocused();
});
