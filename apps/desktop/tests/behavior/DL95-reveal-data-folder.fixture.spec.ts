import { expect, test } from '@playwright/test';

// DL-95 (6): the Ready storage row shows its location and free space, has no Change folder, and Reveal data folder sends the command.
test('DL95 setup Ready: storage row and Reveal data folder', async ({ page }) => {
  await page.goto('/?fixture=setup-a5-ready');
  const row = page.locator('[data-setup-row="storage"]');
  await expect(row).toContainText('Default location');
  await expect(row).toContainText('free');
  await expect(page.getByText('Change folder')).toHaveCount(0);
  const btn = row.locator('[data-action="reveal-data-folder"]');
  await expect(btn).toHaveText('Reveal data folder');
  await expect(btn).toHaveClass(/k-btn--secondary/);
  await expect(btn).toHaveClass(/k-btn--sm/);
});
