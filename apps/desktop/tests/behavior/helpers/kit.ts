// Role-and-name Playwright helpers for kit components and today's hand-built ARIA widgets (UK/CONVENTIONS § Tests).
import { expect, type Locator, type Page } from '@playwright/test';

/** Click the trigger, wait for the named menu, return it. */
export async function openMenu(page: Page, trigger: Locator, menuName: string): Promise<Locator> {
  const menu = page.getByRole('menu', { name: menuName });
  await trigger.click();
  await expect(menu).toBeVisible();
  return menu;
}

/** Click the menu item with this accessible name. */
export async function pickMenuItem(menu: Locator, name: string | RegExp): Promise<void> {
  await menu.getByRole('menuitem', { name }).click();
}

/** Click the select trigger (button or combobox) named by label and return the listbox. */
export async function openSelect(page: Page, label: string): Promise<Locator> {
  const trigger = page.getByRole('button', { name: label }).or(page.getByRole('combobox', { name: label }));
  await trigger.first().click();
  const listbox = page.getByRole('listbox');
  await expect(listbox).toBeVisible();
  return listbox;
}

/** Click the option with this accessible name in a listbox. */
export async function pickOption(listbox: Locator, name: string | RegExp): Promise<void> {
  await listbox.getByRole('option', { name }).click();
}

/** Fill the text, search or number field with this accessible name. */
export async function fillField(page: Page, label: string, value: string): Promise<void> {
  const field = page
    .getByRole('textbox', { name: label })
    .or(page.getByRole('searchbox', { name: label }))
    .or(page.getByRole('spinbutton', { name: label }));
  await field.first().fill(value);
}

/** Close the named dialog with Escape or its Cancel button, then expect it gone. */
export async function closeDialog(page: Page, name: string, how: 'escape' | 'cancel'): Promise<void> {
  if (how === 'escape') await page.keyboard.press('Escape');
  else await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog', { name })).toHaveCount(0);
}
