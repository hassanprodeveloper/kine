import { expect, test, type Page } from '@playwright/test';

// R7 / W12, the Upload half, on the live-seeded canvas-node-spec (S4-T02): Upload opens the "Upload sheet" panel (Name,
// Choose file, the selected file with its size, Cancel, Add); Add sends `sheet.upload {subjectId, name, path}`. The stub
// engine answers `sheet.probeUpload` with one 2048 x 1024 PNG. Panel focus follows G1.
test.use({ viewport: { width: 1480, height: 1700 } });

type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

const open = async (page: Page) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  const node = page.locator('.k-node--sheet', { has: page.locator('.k-node__title', { hasText: /^Nadia$/ }) });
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
  await expect(page.locator('.k-node--sheet', { has: page.locator('.k-node__title', { hasText: /^Nadia$/ }) }).getByRole('button', { name: 'Upload' })).toBeFocused();
});

test('R7 upload: Cancel closes without sending anything', async ({ page }) => {
  const panel = await open(page);
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel).toHaveCount(0);
  expect(await sent(page)).toEqual([]);
});
