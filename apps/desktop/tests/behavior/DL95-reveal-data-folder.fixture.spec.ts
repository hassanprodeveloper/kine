import { expect, test } from '@playwright/test';

// DL-95 (6): the Ready storage row shows its location and free space, has no Change folder, and Reveal data folder sends the command.
test('DL95 setup Ready: storage row and Reveal data folder', async ({ page }) => {
  await page.goto('/?fixture=setup-a5-ready');
  const row = page.locator('[data-setup-row="storage"]');
  await expect(row).toContainText('/Users/hassan/Kine');
  await expect(row).toContainText('GB free on this drive');
  await expect(page.getByText('Change folder')).toHaveCount(0);
  const btn = row.getByRole('button', { name: 'Reveal data folder' });
  await expect(btn).toHaveText('Reveal data folder');
  await expect(btn).toHaveAttribute('data-variant', 'secondary');
  await expect(btn).toHaveAttribute('data-size', 'sm');
});

test('DL95 Reveal data folder press sends app.revealDataFolder', async ({ page }) => {
  await page.goto('/?fixture=setup-a5-ready&source=live');
  await page.locator('[data-action="reveal-data-folder"]').click();
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string }[] }).__kineFixtureCommands);
  expect(sent.map((c) => c.type)).toContain('app.revealDataFolder');
});
