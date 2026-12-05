import { expect, test } from '@playwright/test';

// DL-81 (headless, live-seeded fixture): the Claude Code status bar item opens the usage popover; Esc closes it.
test('DL81 pressing the Claude Code item shows both usage rows and bars; Esc closes', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const item = page.locator('[data-shell="statusbar"]').getByRole('button', { name: /Claude Code · 42% · 61% wk/ });
  await expect(item).toBeVisible({ timeout: 15_000 });
  await item.click();
  const menu = page.getByRole('dialog', { name: 'Claude Code usage' });
  await expect(menu).toBeVisible();
  await expect(menu).toContainText('Claude Code usage');
  await expect(menu.getByTestId('usage-row-session')).toContainText('5-hour session');
  await expect(menu.getByTestId('usage-row-weekly')).toContainText('Weekly');
  await expect(menu.getByTestId('usage-row-session').locator('.k-progress__fill')).toHaveCSS('width', /^[1-9]/);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});
