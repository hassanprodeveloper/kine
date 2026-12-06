import { expect, test } from '@playwright/test';

type StoreWin = { __kineStore: { setState(f: (s: { ui: object }) => unknown): void; getState(): { ui: { selection: { kind: string; id: string } | null; rightPanel: string | null } } } };

// R1 on the live-seeded scene-review: pressing a row of the Scenes node opens the 420 px scene panel with that scene.
// The seed opens with S05 selected (the reference has its panel open), so the test clears the selection first.
test('R1 live-seeded: a Scenes row press opens the scene panel with that scene', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-panel="title"]')).toHaveText('S05 · EXT. OPEN WATER - NIGHT');

  await page.evaluate(() => (window as unknown as StoreWin).__kineStore.setState((s) => ({ ui: { ...s.ui, selection: null, rightPanel: null } })));
  await expect(panel).toHaveCount(0);

  // Row 4 of the Scenes node ("The last ferry" in the reference; the seed's own slugline is shown).
  await page.getByTestId('scenes-node').getByTestId('scene-row').nth(3).getByRole('button').first().click();
  await expect(panel).toBeVisible();
  await expect(panel.locator('[data-panel="title"]')).toContainText('S04 ·');
  expect(await panel.evaluate((el) => el.getBoundingClientRect().width)).toBe(420);
  const ui = await page.evaluate(() => (window as unknown as StoreWin).__kineStore.getState().ui);
  expect(ui.rightPanel).toBe('scene');
  expect(ui.selection?.kind).toBe('scene');
});
