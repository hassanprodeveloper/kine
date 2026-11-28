import { expect, test } from '@playwright/test';

// G6: Home tab cannot be closed; every project is a closable tab.
test('G6 Home has no close control; each project tab closes', async ({ page }) => {
  await page.goto('/?fixture=shell-home');
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveText(['Home', 'Card Film', 'The Last Ferry']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.first().getByRole('button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close Card Film' }).click();
  await expect(tabs).toHaveText(['Home', 'The Last Ferry']);
  // Keyboard: focus the close control and press Enter.
  await page.getByRole('button', { name: 'Close The Last Ferry' }).focus();
  await page.keyboard.press('Enter');
  await expect(tabs).toHaveText(['Home']);
});
