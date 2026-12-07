import { expect, test } from '@playwright/test';

// DUX4: the sidebar is keyboard-complete: destinations by arrows and type-ahead, film row menu by Shift+F10.
// A-U1-T02-4: the fixtures do not route (a click on Providers leaves the sidebar on its fixed `active`), so Enter's
// onDestination call is covered in Sidebar.test.tsx; here Enter must leave focus on the option.
test('DUX4 destinations: ArrowDown, type-ahead and Enter', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const list = page.getByRole('listbox', { name: 'Destinations' });
  await list.getByRole('option', { name: 'Home' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(list.getByRole('option', { name: 'Skills' })).toBeFocused();
  await page.keyboard.type('p');
  await expect(list.getByRole('option', { name: 'Providers' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(list.getByRole('option', { name: 'Providers' })).toBeFocused();
});

test('DUX4 film row: Shift+F10 opens the menu, Rename focuses the field, Escape closes only the menu', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const row = page.locator('[data-shell="sidebar"]').getByRole('row').first();
  await row.focus();
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu', { name: /actions$/ });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(page.locator('[data-shell="sidebar"]')).toBeVisible();
  await row.focus();
  await page.keyboard.press('Shift+F10');
  await expect(menu).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Film name' })).toBeFocused();
});
