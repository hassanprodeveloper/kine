import { expect, test, type Page } from '@playwright/test';

// DL-98 (headless, live-seeded `elements-tess`): the Variant 1 section's strip shows v01 (locked) and v02; Compare opens both;
// Use this version on the in-use look lists the shot, and Replace sends `look.lock` with `confirm: true`.
test.use({ viewport: { width: 1480, height: 1700 } });

const panel = (page: Page) => page.getByRole('complementary', { name: 'Element details' });
type Sent = { type: string; payload: Record<string, unknown> };
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent[] }).__kineFixtureCommands);

async function openTess(page: Page): Promise<void> {
  await page.goto('/?fixture=elements-tess&source=live');
  await expect(page.getByTestId('elements-node')).toBeAttached({ timeout: 15_000 });
  await page.getByTestId('elements-node').getByTestId('element-card').filter({ hasText: 'Tess' }).click();
  await expect(panel(page).locator('[data-panel="title"]')).toHaveText('Tess');
}

test('DL98 the strip shows v01 locked and v02; Compare opens both', async ({ page }) => {
  await openTess(page);
  const strip = panel(page).getByTestId('version-strip').first();
  await expect(strip.locator('[data-version]')).toHaveCount(2);
  await expect(strip.locator('[data-version="v01"]')).toHaveAttribute('aria-checked', 'true');
  await expect(strip.locator('[data-version="v02"]')).toHaveAttribute('aria-checked', 'false');
  await strip.locator('[data-version="v02"]').click();
  const dialog = page.getByRole('dialog', { name: 'Compare v02' });
  await expect(dialog.getByTestId('compare-side')).toHaveCount(2);
  await expect(dialog.getByRole('button', { name: 'Keep current' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep current' }).click();
  await expect(dialog).toHaveCount(0);
});

test('DL98 Use this version on the in-use look lists the shot; Replace re-sends with confirm', async ({ page }) => {
  await openTess(page);
  await panel(page).getByTestId('version-strip').first().locator('[data-version="v02"]').click();
  await page.getByRole('dialog', { name: 'Compare v02' }).getByRole('button', { name: 'Use this version' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Replace sheet' });
  await expect(confirm).toContainText('Replace sheet? These shots keep their finished takes; new generations use the new sheet.');
  await expect(confirm.getByTestId('affected-shots').locator('li')).toHaveCount(1);
  await confirm.getByRole('button', { name: 'Replace' }).click();
  await expect(confirm).toHaveCount(0);
  const locks = (await sent(page)).filter((c) => c.type === 'look.lock');
  expect(locks[0]?.payload).toMatchObject({ action: 'lock' });
  expect(locks[0]?.payload).not.toHaveProperty('confirm');
  expect(locks[1]?.payload).toMatchObject({ action: 'lock', confirm: true });
});
