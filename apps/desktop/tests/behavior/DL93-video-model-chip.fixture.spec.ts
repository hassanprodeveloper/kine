import { expect, test } from '@playwright/test';

// DL-93 (1), (3) as moved by DL-131: the card has no model chip; the shot's details panel holds the Model select (default named,
// only usable video models) and the warning row of a shot whose model is not usable.
// Headless, live-seeded `canvas-full-pipeline`: the not-generated card (SH05, no model) opens the panel with the default model; a
// pick sends `shot.update` with that modelId. The shot set to an unusable model (SH04) shows the warning row in its panel.
test.use({ viewport: { width: 3528, height: 1560 } });

type Sent = { type: string; payload: Record<string, unknown> }[];

test('DL93 the card has no model chip; the panel shows the default, lists usable video models, and a pick sends shot.update', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const card = page.locator('[data-card-state="empty"][data-shot="SH05"]');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.getByTestId('model-chip')).toHaveCount(0);
  await card.click({ position: { x: 20, y: 10 } });
  const panel = page.getByRole('complementary', { name: 'Inspector' });
  const select = panel.getByRole('button', { name: /Model/ }).first();
  await expect(select).toContainText('Default · Seedance 2.5');
  await select.click();
  const list = page.getByRole('listbox');
  await expect(list.getByRole('option')).toContainText(['Seedance 2.5', 'Kling 3.0']);
  await list.getByRole('option', { name: 'Kling 3.0' }).click();
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
  const update = sent.filter((c) => c.type === 'shot.update');
  expect(update).toHaveLength(1);
  expect(update[0]!.payload).toMatchObject({ modelId: 'kling-3.0' });
});

test('DL93 a shot with an unusable model shows the warning row in its panel, not on the card', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const card = page.locator('[data-card-state="waiting"][data-shot="SH04"]');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.getByTestId('model-warning')).toHaveCount(0);
  await card.click({ position: { x: 20, y: 10 } });
  const warning = page.getByRole('complementary', { name: 'Inspector' }).getByTestId('model-warning');
  await expect(warning).toHaveCount(1);
  await expect(warning).toContainText('is not available');
  await expect(warning.getByRole('button', { name: 'Open Providers' })).toHaveCount(0); // usable models exist: only the Model select changes it
});
