import { expect, test } from '@playwright/test';

// DL-93 (3), headless, live-seeded `canvas-full-pipeline`: the selected video card's inspector has a Model select listing only usable
// video models; changing it sends `shot.update`. Selecting a Shots node shows "Model for all shots", which sends `shot.updateMany`.
test.use({ viewport: { width: 3528, height: 1560 } });

type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: import('@playwright/test').Page): Promise<Sent> =>
  page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

test('DL93 the inspector Model select lists usable video models and a change sends shot.update', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const select = page.getByRole('complementary', { name: 'Inspector' }).getByLabel('Model', { exact: true });
  await expect(select).toBeVisible({ timeout: 15_000 });
  const names = await select.locator('option').allTextContents();
  expect(names).toContain('Seedance 2.5');
  expect(names).toContain('Kling 3.0');
  expect(names).not.toContain('Hailuo 02');
  await select.selectOption({ label: 'Kling 3.0' });
  await expect.poll(async () => (await sent(page)).filter((c) => c.type === 'shot.update').length).toBe(1);
  expect((await sent(page)).find((c) => c.type === 'shot.update')!.payload).toMatchObject({ modelId: 'kling-3.0' });
});

test('DL93 a selected Shots node offers Model for all shots and sends shot.updateMany', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.locator('.k-vcard').first()).toBeVisible({ timeout: 15_000 });
  // The outline's scene row focuses and selects that scene's Shots node.
  await page.getByRole('tree', { name: 'Outline' }).getByRole('treeitem', { name: /^S01/ }).click();
  const all = page.getByRole('complementary', { name: 'Inspector' }).getByLabel('Model for all shots');
  await expect(all).toBeVisible();
  await all.selectOption({ label: 'Kling 3.0' });
  await expect.poll(async () => (await sent(page)).filter((c) => c.type === 'shot.updateMany').length).toBe(1);
  expect((await sent(page)).find((c) => c.type === 'shot.updateMany')!.payload).toMatchObject({ modelId: 'kling-3.0' });
});
