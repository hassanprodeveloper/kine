import { expect, test, type Page } from '@playwright/test';

// R7 / W12, the Upload half (the Generate half is at the end), on the live-seeded canvas-node-spec (S4-T02; S8-T05: from the Element panel's Looks tab, opened from the card): Upload opens the "Upload sheet" panel (Name,
// Choose file, the selected file with its size, Cancel, Add); Add sends `sheet.upload {subjectId, name, path}`. The stub
// engine answers `sheet.probeUpload` with one 2048 x 1024 PNG. Panel focus follows G1.
test.use({ viewport: { width: 1480, height: 1700 } });

type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

/** Presses the subject's card on the Elements node; returns the opened Element panel. */
const openElement = async (page: Page, name: string) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  await page.getByTestId('element-card').filter({ hasText: name }).click();
  const panel = page.getByRole('complementary', { name: 'Element details' });
  await expect(panel.locator('.k-inspector__title')).toHaveText(name);
  return panel;
};

const open = async (page: Page) => {
  const node = await openElement(page, 'Nadia');
  await node.getByRole('button', { name: 'Upload' }).click();
  return page.getByRole('dialog', { name: 'Upload sheet' });
};

test('R7 upload: the panel shows its copy and Add waits for a chosen file', async ({ page }) => {
  const panel = await open(page);
  await expect(panel.getByText('PNG or JPG. One image holding every view.')).toBeVisible();
  await expect(panel.getByLabel('Name')).toHaveValue('Look 1');
  await expect(panel.getByRole('button', { name: 'Add' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Choose file' }).click();
  await expect(panel.getByText('Selected file')).toBeVisible();
  await expect(panel.getByText('ali_suit_sheet.png')).toBeVisible();
  await expect(panel.getByText('2048 × 1024 · copied into the project folder')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Add' })).toBeEnabled();
});

test('R7 upload: Add sends sheet.upload with the subject, the name and the picked path', async ({ page }) => {
  const panel = await open(page);
  await panel.getByLabel('Name').fill('Suit');
  await panel.getByRole('button', { name: 'Choose file' }).click();
  await panel.getByRole('button', { name: 'Add' }).click();
  await expect.poll(async () => (await sent(page)).map((c) => c.type)).toContain('sheet.upload');
  const cmd = (await sent(page)).find((c) => c.type === 'sheet.upload')!;
  expect(cmd.payload).toMatchObject({ name: 'Suit', path: '/fixture/ali_suit_sheet.png' });
  expect(typeof cmd.payload['subjectId']).toBe('string');
  expect((await sent(page)).map((c) => c.type)).not.toContain('look.create');
});

test('R7 upload (G1): focus moves into the panel, Tab stays inside, Esc closes and returns focus to Upload', async ({ page }) => {
  const panel = await open(page);
  await expect(panel).toBeVisible();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await panel.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Element details' }).getByRole('button', { name: 'Upload' })).toBeFocused();
});

test('R7 upload: Cancel closes without sending anything', async ({ page }) => {
  const panel = await open(page);
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel).toHaveCount(0);
  expect(await sent(page)).toEqual([]);
});

// The Generate half (S4-T04): "New look · <name>" / "New variant · <name>"; the first Generate sheet asks Claude for the prompt
// (`sheet.writePrompt`, nothing created), the written prompt shows editable, the second sends `sheet.generate` for one new variant.
const openGenerate = async (page: Page, title: string, dialog: string) => {
  const node = await openElement(page, title);
  await node.locator('.k-mini--add').click();
  await page.getByRole('menuitem', { name: 'Generate with AI' }).click();
  return page.getByRole('dialog', { name: dialog });
};

test('R7 generate (character): Claude writes the prompt, the user edits it, Generate sheet sends one variant', async ({ page }) => {
  const panel = await openGenerate(page, 'Ali', 'New look · Ali');
  await expect(panel.getByText('Claude turns this into the sheet prompt. You can edit it before generating.')).toBeVisible();
  await expect(panel.getByText('Skills')).toBeVisible();
  await panel.getByLabel('Look name').fill('Injured');
  await panel.getByLabel('Describe the look').fill('Torn jacket');
  await expect(panel.getByLabel('Sheet prompt')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Generate sheet' }).click();
  await expect(panel.getByLabel('Sheet prompt')).toHaveValue('Fixture sheet prompt written by Claude.');
  expect((await sent(page)).map((c) => c.type)).toEqual(['sheet.writePrompt']);
  await panel.getByLabel('Sheet prompt').fill('Edited prompt');
  await panel.getByRole('button', { name: 'Generate sheet' }).click();
  await expect(panel).toHaveCount(0);
  const cmds = await sent(page);
  expect(cmds.map((c) => c.type)).toEqual(['sheet.writePrompt', 'sheet.generate']);
  expect(cmds[0]!.payload).toMatchObject({ name: 'Injured', description: 'Torn jacket' });
  expect(cmds[1]!.payload).toMatchObject({ name: 'Injured', description: 'Torn jacket', prompt: 'Edited prompt' });
  expect(cmds.map((c) => c.type)).not.toContain('look.create');
});

test('R7 generate (prop): the variant panel and Cancel sends nothing', async ({ page }) => {
  const panel = await openGenerate(page, 'Ferry ticket', 'New variant · Ferry ticket');
  await expect(panel.getByLabel('Variant name')).toHaveValue(/^Variant \d+$/);
  await expect(panel.getByText('One image: front, side, back, detail')).toBeVisible();
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel).toHaveCount(0);
  expect(await sent(page)).toEqual([]);
});
