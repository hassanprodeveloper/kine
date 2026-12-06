import { expect, test, type Page } from '@playwright/test';

// DL-84 (headless, live-seeded `elements-sarah`): the Character sheets tab shows one section per variant (Sarah: Variant 1 empty, Variant 2
// ready); "Add variant" adds a third; pressing the image opens the viewer and Esc closes it; the preview carries no badge; the Elements
// card shows Sarah's sheet instead of the placeholder.
test.use({ viewport: { width: 1480, height: 1700 } });

const panel = (page: Page) => page.getByRole('complementary', { name: 'Element details' });

async function openSarah(page: Page): Promise<void> {
  await page.goto('/?fixture=elements-sarah&source=live');
  await expect(page.getByTestId('elements-node')).toBeAttached({ timeout: 15_000 });
  await page.getByTestId('elements-node').getByTestId('element-card').filter({ hasText: 'Sarah' }).click();
  await expect(panel(page).locator('.k-inspector__title')).toHaveText('Sarah');
}

test('DL84 the tab is "Character sheets" with two sections, Variant 1 empty and Variant 2 with its image', async ({ page }) => {
  await openSarah(page);
  await expect(panel(page).getByRole('tab', { selected: true })).toHaveText('Character sheets');
  const sections = panel(page).getByTestId('variant-section');
  await expect(sections).toHaveCount(2);
  await expect(sections.nth(0).getByRole('heading')).toHaveText('Variant 1');
  await expect(sections.nth(0).getByTestId('sheet-preview')).toHaveText('No sheet yet');
  await expect(sections.nth(1).getByRole('heading')).toHaveText('Variant 2');
  await expect(sections.nth(1).getByTestId('sheet-preview').locator('img')).toBeVisible();
  for (const name of ['Upload', 'Generate with AI', 'Remove']) await expect(sections.nth(1).getByRole('button', { name, exact: true })).toBeVisible();
});

test('DL84 Add variant adds a third section named Variant 3', async ({ page }) => {
  await openSarah(page);
  await panel(page).getByRole('button', { name: 'Add variant' }).click();
  await expect(panel(page).getByTestId('variant-section')).toHaveCount(3);
  await expect(panel(page).getByTestId('variant-section').nth(2).getByRole('heading')).toHaveText('Variant 3');
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string; payload: Record<string, unknown> }[] }).__kineFixtureCommands);
  expect(sent.find((c) => c.type === 'look.create')?.payload).toMatchObject({ name: 'Variant 3' });
});

test('DL84 pressing the image opens the viewer titled with the variant; Esc closes it; the preview has no badge', async ({ page }) => {
  await openSarah(page);
  const preview = panel(page).getByTestId('variant-section').nth(1).getByTestId('sheet-preview');
  await expect(preview.locator('.k-badge')).toHaveCount(0);
  await expect(preview).not.toContainText(/take/i);
  await preview.click();
  const viewer = page.getByRole('dialog', { name: 'Variant 2' });
  await expect(viewer).toBeVisible();
  await expect(viewer.getByTestId('sheet-viewer-image')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
});

test('DL84 the Elements card shows Sarah\'s sheet, not the placeholder', async ({ page }) => {
  await openSarah(page);
  const card = page.getByTestId('elements-node').getByTestId('element-card').filter({ hasText: 'Sarah' });
  await expect(card.locator('img')).toBeVisible();
  await expect(card.locator('.k-badge')).toHaveText('Ready');
});
