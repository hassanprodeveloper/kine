import { expect, test, type Page } from '@playwright/test';

// DL-70 (headless, live-seeded fixtures): the Elements node draws Characters, Locations and Props sections of cards with
// Locked / Generating / Ready badges and a count; a kind with no subjects has no section.
const node = (page: Page) => page.getByTestId('elements-node');

async function open(page: Page, fixture: string): Promise<void> {
  await page.goto(`/?fixture=${fixture}&source=live`);
  await expect(node(page)).toBeAttached({ timeout: 15_000 });
}

test('DL70 the node has Characters, Locations and Props sections with their cards', async ({ page }) => {
  await open(page, 'canvas-full-pipeline');
  await expect(node(page).getByTestId('elements-section')).toHaveCount(3);
  await expect(node(page).locator('[data-section] [data-part="overline"]')).toHaveText(['Characters', 'Locations', 'Props']);
  const names = (key: string) => node(page).locator(`[data-section="${key}"] [data-testid="element-card"]`);
  await expect(names('character')).toHaveCount(2);
  await expect(names('character').nth(0)).toContainText('Ali');
  await expect(names('character').nth(1)).toContainText('Mara');
  await expect(names('location')).toContainText(['Ferry deck']);
  await expect(names('prop')).toContainText(['Ferry ticket']);
});

test('DL70 the cards carry Locked, Generating and Ready badges and the header the count', async ({ page }) => {
  // Static fixture: the live seed has no locked or generating sheet (no media or card rows for them).
  await page.goto('/?fixture=canvas-full-pipeline');
  const el = page.locator('[data-kind="sheet"]');
  await expect(el).toBeAttached();
  const card = (name: string) => el.getByTestId('element-card').filter({ hasText: name });
  await expect(card('Ali')).toContainText('Locked');
  await expect(card('Mara')).toContainText('Generating');
  await expect(card('Ferry deck')).toContainText('Ready');
  await expect(card('Ferry ticket')).toContainText('Ready');
  await expect(el.locator('[data-part="head"]').first()).toContainText('4');
});

test('DL70 a kind with no subjects is not drawn', async ({ page }) => {
  await open(page, 'elements-no-props');
  await expect(node(page).getByTestId('elements-section')).toHaveCount(2);
  await expect(node(page).locator('[data-section] [data-part="overline"]')).toHaveText(['Characters', 'Locations']);
  await expect(node(page).getByText('Props', { exact: true })).toHaveCount(0);
  await expect(node(page).getByText('Ferry ticket')).toHaveCount(0);
});
