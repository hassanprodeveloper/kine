import { expect, test, type Page } from '@playwright/test';

// DL-80 (headless, live-seeded fixture), as sections since DL-84 (S12-T03): Remove on a variant section, confirm, the section goes.
// The `default` rule is dropped (DL-84 (3)): every section has Remove; the engine refuses a look a shot uses.
const panel = (page: Page) => page.getByRole('complementary', { name: 'Element details' });
const section = (page: Page, name: string) => panel(page).getByTestId('variant-section').filter({ has: page.getByRole('heading', { name, exact: true }) });

async function openDaniel(page: Page): Promise<void> {
  await page.goto('/?fixture=elements-daniel&source=live');
  await expect(page.getByTestId('elements-node')).toBeAttached({ timeout: 15_000 });
  await page.getByTestId('elements-node').getByTestId('element-card').filter({ hasText: 'Daniel' }).click();
  await expect(panel(page)).toContainText('Daniel');
}

test('DL80 every variant section, the first included, has Remove', async ({ page }) => {
  await openDaniel(page);
  await expect(panel(page).getByTestId('variant-section')).toHaveCount(3);
  await expect(panel(page).getByRole('button', { name: 'Remove' })).toHaveCount(3);
});

test('DL80 Remove confirms and removes the section', async ({ page }) => {
  await openDaniel(page);
  await section(page, 'Look 2').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('Remove Look 2? Its sheet images stay in the film folder.')).toBeVisible();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(section(page, 'Look 2')).toHaveCount(0);
  await expect(panel(page).getByTestId('variant-section')).toHaveCount(2);
});

test('DL80 a look a shot uses is refused with its message inline', async ({ page }) => {
  await openDaniel(page);
  await section(page, 'Look 3').getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(section(page, 'Look 3').getByRole('alert')).toContainText('Used by 1 shot');
  await expect(section(page, 'Look 3')).toHaveCount(1);
});
