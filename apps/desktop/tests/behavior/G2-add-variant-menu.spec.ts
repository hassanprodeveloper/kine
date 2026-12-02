import { expect, test, type Page } from '@playwright/test';

// G2 on the live "+ Look" / "+ Variant" menu (S2-T17, S8-T05: in the Element panel's Looks tab, opened from the card): click opens it, arrows move, Enter selects, Esc closes and returns
// focus to the chip. The open menu is not seed state, so it is checked here and diffed static only
// (reference/canvas-node-spec.html "+ Look / + Variant menu").
test.use({ viewport: { width: 1480, height: 1700 } });

type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

/** Presses the subject's card on the Elements node, then returns the add chip of the opened panel. */
const chipOf = async (page: Page, name: string, label: string) => {
  await page.getByTestId('element-card').filter({ hasText: name }).click();
  const panel = page.getByRole('complementary', { name: 'Element details' });
  await expect(panel.locator('.k-inspector__title')).toHaveText(name);
  return panel.locator('.k-mini--add', { hasText: label });
};

test('G2 add menu: the chip opens the two choices; arrows move, Esc closes and focuses the chip', async ({ page }) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  const chip = await chipOf(page, 'Ali', '+ Look');
  const menu = page.getByRole('menu', { name: 'Add look' });
  await expect(menu).toHaveCount(0);
  await chip.click();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveText(['Generate with AI', 'Upload sheet from this computer']);
  await expect(menu.getByRole('menuitem', { name: 'Generate with AI' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Upload sheet from this computer' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Generate with AI' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(menu.getByRole('menuitem', { name: 'Upload sheet from this computer' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(chip).toBeFocused();
  expect(await sent(page)).toEqual([]);
});

test('G2 add menu: Enter on Upload opens the upload panel (+ Variant on a prop); Add sends sheet.upload', async ({ page }) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  await (await chipOf(page, 'Ferry ticket', '+ Variant')).click();
  const menu = page.getByRole('menu', { name: 'Add variant' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  // Upload opens the upload panel (S4-T02); Add sends sheet.upload with the chosen file.
  await page.getByRole('button', { name: 'Choose file' }).click();
  await expect(page.getByTestId('upload-selected')).toBeVisible();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect.poll(async () => (await sent(page)).map((c) => c.type)).toContain('sheet.upload');
  expect((await sent(page)).find((c) => c.type === 'sheet.upload')?.payload).toMatchObject({ name: 'Variant 3' });
});

test('G2 add menu: a press outside closes it', async ({ page }) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  await (await chipOf(page, 'Ali', '+ Look')).click();
  const menu = page.getByRole('menu', { name: 'Add look' });
  await expect(menu).toBeVisible();
  await page.getByRole('complementary', { name: 'Element details' }).locator('.k-inspector__title').click();
  await expect(menu).toHaveCount(0);
});
