import { expect, test } from '@playwright/test';
import { openMenu, pickMenuItem } from './helpers/kit';

// DL-83 (headless, live-seeded fixture): the running item opens the menu grouped by project; a sheet row opens the Element panel; Esc closes.
test('DL83 pressing the running item lists the groups; a sheet row opens the Element panel; Esc closes', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const item = page.locator('[data-shell="statusbar"]').getByRole('button', { name: /generation.* running/ });
  await expect(item).toBeVisible({ timeout: 15_000 });
  await expect(item).toHaveText('1 generation running');
  const menu = await openMenu(page, item, 'Running generations');
  await expect(menu).toContainText('Running generations');
  await expect(menu.getByTestId('running-group')).toHaveCount(3);
  await expect(menu.getByTestId('running-row')).toHaveCount(4);
  await expect(menu).toContainText('Card Film');
  await expect(menu).toContainText('Studio');
  await expect(menu).toContainText('Seedream 4.0');
  await expect(menu).toContainText('2m');
  await pickMenuItem(menu, /Ali · default/);
  await expect(menu).toHaveCount(0);
  const panel = page.getByRole('complementary', { name: 'Element details' });
  await expect(panel).toContainText('Ali');
  await expect(page.getByTestId('element-looks')).toBeVisible();
  await openMenu(page, item, 'Running generations');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  // Keyboard: ArrowDown + Enter runs the focused row.
  await openMenu(page, item, 'Running generations');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
});
