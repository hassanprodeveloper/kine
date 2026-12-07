import { expect, test } from '@playwright/test';
import { openSelect, pickOption } from './helpers/kit';

// DL-93 (3), headless, live-seeded `canvas-full-pipeline`: the selected video card's inspector has a Model select listing only usable
// video models; changing it sends `shot.update`. Selecting a Shots node shows "Model for all shots", which sends `shot.updateMany`.
test.use({ viewport: { width: 3528, height: 1560 } });

type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: import('@playwright/test').Page): Promise<Sent> =>
  page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

test('DL93 the inspector Model select lists usable video models and a change sends shot.update', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.getByRole('button', { name: /Model/ }).first()).toBeVisible({ timeout: 15_000 });
  await inspector.getByRole('button', { name: /Model$/ }).click();
  const list = page.getByRole('listbox');
  await expect(list).toBeVisible();
  const names = await list.getByRole('option').allTextContents();
  expect(names).toContain('Seedance 2.5');
  expect(names).toContain('Kling 3.0');
  expect(names).not.toContain('Hailuo 02');
  await pickOption(list, 'Kling 3.0');
  await expect.poll(async () => (await sent(page)).filter((c) => c.type === 'shot.update').length).toBe(1);
  expect((await sent(page)).find((c) => c.type === 'shot.update')!.payload).toMatchObject({ modelId: 'kling-3.0' });
});

test('DL93 a selected Shots node offers Model for all shots and sends shot.updateMany', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.locator('[data-card-state]').first()).toBeVisible({ timeout: 15_000 });
  // The outline's scene row focuses and selects that scene's Shots node.
  await page.getByRole('treegrid', { name: 'Outline' }).getByRole('row', { name: /^S01/ }).click();
  await expect(page.getByRole('complementary', { name: 'Inspector' }).getByRole('button', { name: /Model for all shots/ })).toBeVisible();
  await pickOption(await openSelect(page, 'Model for all shots'), 'Kling 3.0');
  await expect.poll(async () => (await sent(page)).filter((c) => c.type === 'shot.updateMany').length).toBe(1);
  expect((await sent(page)).find((c) => c.type === 'shot.updateMany')!.payload).toMatchObject({ modelId: 'kling-3.0' });
});
