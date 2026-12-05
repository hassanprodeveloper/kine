import { expect, test } from '@playwright/test';
import { openMenu } from './helpers/kit';

// The kit menu is labelled by its trigger (React Aria), so its role name is the chip's label; aria-label "Video model" stays as the fallback.
// DL-93 (3), headless, live-seeded `canvas-full-pipeline`: the not-generated card (SH05, no model) shows a chip with the default
// model; its menu lists only usable video models; choosing one sends `shot.update` with that modelId and the chip shows it. The
// shot set to an unusable model (SH04) shows the warning row with "Choose model", which opens the same menu.
test.use({ viewport: { width: 3528, height: 1560 } });

type Sent = { type: string; payload: Record<string, unknown> }[];

test('DL93 the chip shows the default, lists usable video models, and a pick sends shot.update', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const card = page.locator('.k-vcard--empty[data-shot="SH05"]');
  await expect(card).toBeVisible({ timeout: 15_000 });
  const chip = card.getByTestId('model-chip');
  await expect(chip).toHaveText('Default · Seedance 2.5');
  const menu = await openMenu(page, chip, 'Default · Seedance 2.5');
  await expect(menu.getByRole('menuitemradio')).toHaveText(['Seedance 2.5Default', 'Kling 3.0']);
  await menu.getByRole('menuitemradio', { name: 'Kling 3.0' }).click();
  await expect(menu).toHaveCount(0);
  await expect(chip).toHaveText('Kling 3.0');
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
  const update = sent.filter((c) => c.type === 'shot.update');
  expect(update).toHaveLength(1);
  expect(update[0]!.payload).toMatchObject({ modelId: 'kling-3.0' });
});

test('DL93 a shot with an unusable model shows the warning row; Choose model opens the chip menu', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const warning = page.getByTestId('model-warning');
  await expect(warning).toHaveCount(1, { timeout: 15_000 });
  await expect(warning).toContainText('is not available');
  await expect(warning.getByRole('button', { name: 'Open Providers' })).toHaveCount(0); // usable models exist: only Choose model (ShotModel warningActions)
  await warning.getByRole('button', { name: 'Choose model' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
});

test('DL93 keyboard: Enter opens the chip menu, arrows move, Enter picks, Escape closes and returns focus to the chip', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const chip = page.locator('.k-vcard--empty[data-shot="SH05"]').getByTestId('model-chip');
  await expect(chip).toBeVisible({ timeout: 15_000 });
  await chip.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitemradio').nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(chip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(chip).toHaveText('Kling 3.0');
});
