import { expect, test } from '@playwright/test';

// PV1 on the live-seeded Providers page (S6-T13): every provider row shows a state word and an icon, the selected row is k-setup--sel,
// the empty state draws its copy, the first tab is labelled Providers and cannot be closed, and the status bar reads the seeded rows.
test.use({ viewport: { width: 1440, height: 900 } });

test('PV1 list: Connected, Paused, Rejected and Not connected rows, each with a word and an icon', async ({ page }) => {
  await page.goto('/?fixture=providers-list&source=live');
  const row = (id: string) => page.locator(`[data-provider-row="${id}"]`);
  await expect(row('byteplus')).toContainText('Key works');
  await expect(row('byteplus')).toHaveClass(/k-setup--sel/);
  await expect(row('kling')).toContainText('Out of credits. 3 jobs are waiting.');
  await expect(row('kling').getByRole('button', { name: 'Resume' })).toBeVisible();
  await expect(row('minimax')).toContainText('Key rejected by MiniMax. Paste it again.');
  await expect(row('minimax')).toContainText('Rejected');
  await expect(row('higgsfield')).toContainText('No key');
  await expect(row('higgsfield').getByRole('button', { name: 'Add key' })).toBeVisible();
  for (const id of ['byteplus', 'kling', 'minimax', 'higgsfield']) {
    await expect(row(id).locator('.k-setup__status svg')).toHaveCount(1);
    await expect(row(id)).toHaveAttribute('aria-label', /: (Connected|Paused|Rejected|Not connected)$/);
  }
  await expect(page.getByText('Bring your own keys. Kine lists only the models from providers you connect.')).toBeVisible();
});

test('PV1 first tab is labelled Providers and has no close control', async ({ page }) => {
  await page.goto('/?fixture=providers-list&source=live');
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(1);
  await expect(tabs.first()).toHaveText('Providers');
  await expect(page.getByRole('button', { name: /^Close/ })).toHaveCount(0);
});

test('PV1 empty state and its status bar', async ({ page }) => {
  await page.goto('/?fixture=providers-empty&source=live');
  await expect(page.getByText('No providers yet')).toBeVisible();
  await expect(page.getByText('Available: BytePlus, Kling, MiniMax, Higgsfield')).toBeVisible();
  const bar = page.locator('.k-statusbar');
  for (const t of ['Kling: paused', '412 GB free', '2 generations running']) await expect(bar).toContainText(t);
});
