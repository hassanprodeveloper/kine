import { expect, test, type Page } from '@playwright/test';

// G2 on the live "+ Add variant" button (S2-T17, S8-T05, S12-T03: the chip row and its menu are gone, DL-84): in the Element panel's sheets tab
// (opened from the card) the button sits after the last section, is keyboard-operable, and sends `look.create` with the next "Variant <n>".
// Each section's Upload / Generate with AI open their dialogs for that variant; Esc closes a dialog and returns focus to the button.
test.use({ viewport: { width: 1480, height: 1700 } });

type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

const openElement = async (page: Page, name: string) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  await page.getByTestId('element-card').filter({ hasText: name }).click();
  const panel = page.getByRole('complementary', { name: 'Element details' });
  await expect(panel.locator('[data-panel="title"]')).toHaveText(name);
  return panel;
};

test('G2 add variant: one section per look, the button after the last; Enter adds the next "Variant <n>"', async ({ page }) => {
  const panel = await openElement(page, 'Ali');
  await expect(panel.getByTestId('variant-section')).toHaveCount(2);
  const add = panel.getByRole('button', { name: 'Add variant' });
  await add.focus();
  await page.keyboard.press('Enter');
  await expect(panel.getByTestId('variant-section')).toHaveCount(3);
  expect((await sent(page)).find((c) => c.type === 'look.create')?.payload).toMatchObject({ name: 'Variant 1' });
  await page.keyboard.press('Enter');
  await expect(panel.getByTestId('variant-section')).toHaveCount(4);
  expect((await sent(page)).filter((c) => c.type === 'look.create').map((c) => c.payload['name'])).toEqual(['Variant 1', 'Variant 2']);
});

test('G2 add variant: a section Upload opens its dialog for that variant; Esc closes it and focus returns to Upload; Add sends sheet.upload', async ({ page }) => {
  const panel = await openElement(page, 'Ferry ticket');
  const section = panel.getByTestId('variant-section').nth(1);
  const upload = section.getByRole('button', { name: 'Upload', exact: true });
  await upload.click();
  const dialog = page.getByRole('dialog', { name: 'Upload sheet' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(upload).toBeFocused();
  await upload.click();
  await dialog.getByRole('button', { name: 'Choose file' }).click();
  await expect(page.getByTestId('upload-selected')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect.poll(async () => (await sent(page)).map((c) => c.type)).toContain('sheet.upload');
  const cmds = await sent(page);
  expect(cmds.map((c) => c.type)).not.toContain('look.create');
  expect(typeof cmds.find((c) => c.type === 'sheet.upload')?.payload['lookId']).toBe('string');
});
