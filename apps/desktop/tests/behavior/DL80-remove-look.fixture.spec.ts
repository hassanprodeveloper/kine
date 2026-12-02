import { expect, test, type Page } from '@playwright/test';

// DL-80 (headless, live-seeded fixture): Remove look in the Element panel's Looks tab, confirm, the chip goes and `default` shows.
const panel = (page: Page) => page.getByRole('complementary', { name: 'Element details' });
const chip = (page: Page, name: string) => panel(page).getByTestId('look-chip').filter({ hasText: new RegExp(`^${name}$`) });

async function openDaniel(page: Page): Promise<void> {
  await page.goto('/?fixture=elements-daniel&source=live');
  await expect(page.getByTestId('elements-node')).toBeAttached({ timeout: 15_000 });
  await page.getByTestId('elements-node').getByTestId('element-card').filter({ hasText: 'Daniel' }).click();
  await expect(panel(page)).toContainText('Daniel');
}

test('DL80 the default look shows no Remove look button', async ({ page }) => {
  await openDaniel(page);
  await chip(page, 'default').click();
  await expect(panel(page).getByRole('button', { name: 'Remove look' })).toHaveCount(0);
});

test('DL80 Remove look confirms, removes the chip and falls back to default', async ({ page }) => {
  await openDaniel(page);
  await chip(page, 'Look 2').click();
  await panel(page).getByRole('button', { name: 'Remove look' }).click();
  await expect(page.getByText('Remove Look 2? Its sheet images stay in the project folder.')).toBeVisible();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(chip(page, 'Look 2')).toHaveCount(0);
  await expect(chip(page, 'default')).toHaveAttribute('aria-pressed', 'true');
  await expect(panel(page).getByRole('button', { name: 'Remove look' })).toHaveCount(0);
});

test('DL80 a look a shot uses is refused with its message inline', async ({ page }) => {
  await openDaniel(page);
  await chip(page, 'Look 3').click();
  await panel(page).getByRole('button', { name: 'Remove look' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(panel(page).getByRole('alert')).toContainText('Used by 1 shot');
  await expect(chip(page, 'Look 3')).toHaveCount(1);
});
