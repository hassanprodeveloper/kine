import { expect, test } from '@playwright/test';
import { fillField } from './helpers/kit';

// DUX2: a modal closes on a backdrop click unless it holds unsaved input. Cancel always closes it.
const backdrop = (page: import('@playwright/test').Page) => page.locator('.react-aria-ModalOverlay');

test('DUX2 a clean modal closes on a backdrop click', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Rename shot' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename shot' });
  await expect(dialog).toBeVisible();
  await backdrop(page).click({ position: { x: 4, y: 60 } });
  await expect(dialog).toBeHidden();
});

test('DUX2 a dirty modal ignores the backdrop; Cancel closes it', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Rename shot' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename shot' });
  await fillField(page, 'Shot name', 'Harbour wide');
  await backdrop(page).click({ position: { x: 4, y: 60 } });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
});
