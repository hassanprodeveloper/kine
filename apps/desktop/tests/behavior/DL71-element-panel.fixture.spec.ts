import { expect, test, type Page } from '@playwright/test';

// DL-71 (headless, live-seeded fixture): a card press opens the Element panel on Looks; the tabs switch; a Scenes row opens
// the scene panel; Esc closes the panel.
const panel = (page: Page) => page.getByRole('complementary', { name: 'Element details' });
const card = (page: Page, name: string) => page.getByTestId('elements-node').getByTestId('element-card').filter({ hasText: name });
const tab = (page: Page, name: string) => panel(page).getByRole('tablist', { name: 'Element tabs' }).getByRole('tab', { name, exact: true });

async function open(page: Page): Promise<void> {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.getByTestId('elements-node')).toBeAttached({ timeout: 15_000 });
  // The seed opens with a shot card selected; pressing an element card replaces that selection.
  await expect(panel(page)).toHaveCount(0);
}

test('DL71 pressing a card opens the panel on Looks and marks the card pressed', async ({ page }) => {
  await open(page);
  await card(page, 'Ali').click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toContainText('Ali');
  await expect(tab(page, 'Character sheets')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('element-looks')).toBeVisible();
  await expect(card(page, 'Ali')).toHaveAttribute('data-pressed', 'true');
});

test('DL71 the tabs switch between Looks, Details and Scenes', async ({ page }) => {
  await open(page);
  await card(page, 'Ferry deck').click();
  await tab(page, 'Details').click();
  await expect(tab(page, 'Details')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'Sheets')).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByTestId('element-looks')).toHaveCount(0);
  await tab(page, 'Scenes').click();
  await expect(tab(page, 'Scenes')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('grid', { name: 'Scenes' }).getByRole('row')).toHaveCount(3);
});

test('DL71 a Scenes row opens the scene panel in place of the element panel', async ({ page }) => {
  await open(page);
  await card(page, 'Ferry deck').click();
  await tab(page, 'Scenes').click();
  await page.getByRole('grid', { name: 'Scenes' }).getByRole('row').first().click();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Scene details' })).toBeVisible();
});

test('DL71 Esc closes the panel and unpresses the card', async ({ page }) => {
  await open(page);
  await card(page, 'Mara').click();
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(card(page, 'Mara')).not.toHaveAttribute('data-pressed', 'true');
});
