import { expect, test, type Page } from '@playwright/test';

// W13 on the live-seeded canvas-node-spec (S2-T17): a sheet node with no sheet draws "No sheet yet" and both choices, Upload
// and Generate with AI, in place of the image. Until S4 the two choices open today's flows: Upload sends `look.create` (the
// variant is created first, node-first) and then `sheet.upload`; Generate with AI opens the sheet prompt dialog.
test.use({ viewport: { width: 1480, height: 1700 } });

type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

const NODES = ['Nadia', 'Lantern', 'Customs'];

test('W13 live-seeded: the three empty sheet nodes show No sheet, a No sheet badge and both choices', async ({ page }) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  for (const name of NODES) {
    const node = page.locator('.k-node--sheet', { has: page.locator('.k-node__title', { hasText: new RegExp(`^${name}$`) }) });
    await expect(node).toBeVisible();
    await expect(node.locator('.k-node__head .k-badge')).toHaveText('No sheet');
    await expect(node.locator('.k-well--empty')).toHaveText('No sheet yet');
    await expect(node.getByRole('button', { name: 'Upload' })).toBeVisible();
    await expect(node.getByRole('button', { name: 'Generate with AI' })).toBeVisible();
    await expect(node.locator('.k-mini')).toHaveCount(0);
    await expect(node.getByText('One image per variant.')).toBeVisible();
  }
});

test('W13 live-seeded: Upload creates the variant first (Look 1); no fields form is on the node', async ({ page }) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  const node = page.locator('.k-node--sheet', { has: page.locator('.k-node__title', { hasText: /^Nadia$/ }) });
  await node.getByRole('button', { name: 'Upload' }).click();
  await expect.poll(async () => (await sent(page)).map((c) => c.type)).toContain('look.create');
  expect((await sent(page)).find((c) => c.type === 'look.create')?.payload).toMatchObject({ name: 'Look 1' });
  await expect(page.getByText('Save fields')).toHaveCount(0);
});

test('W13 live-seeded: Generate with AI creates the variant first (Variant 1)', async ({ page }) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  const node = page.locator('.k-node--sheet', { has: page.locator('.k-node__title', { hasText: /^Lantern$/ }) });
  await node.getByRole('button', { name: 'Generate with AI' }).click();
  await expect.poll(async () => (await sent(page)).map((c) => c.type)).toContain('look.create');
  expect((await sent(page)).find((c) => c.type === 'look.create')?.payload).toMatchObject({ name: 'Variant 1' });
});
