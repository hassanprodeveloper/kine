import { expect, test, type Page } from '@playwright/test';

// W13 on the live-seeded canvas-node-spec (S2-T17, S8-T05, S12-T03): an element with no variant says so; "Add variant" (DL-84) adds a section
// that draws "No sheet yet" and both choices, Upload and Generate with AI, in place of the image. Upload opens the Upload sheet panel
// and Generate with AI opens the Generate panel, both for that variant; neither creates another variant.
test.use({ viewport: { width: 1480, height: 1700 } });

/** Opens the Element panel from the subject's card on the Elements node. */
const openElement = async (page: Page, name: string) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  await page.getByTestId('element-card').filter({ hasText: name }).click();
  const panel = page.getByRole('complementary', { name: 'Element details' });
  await expect(panel.getByText(name, { exact: true }).first()).toHaveText(name);
  return panel;
};

type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

const NODES = ['Nadia', 'Lantern', 'Customs'];

test('W13 live-seeded: the three empty elements add Variant 1 with No sheet yet and both choices', async ({ page }) => {
  for (const name of NODES) {
    const panel = await openElement(page, name);
    await expect(panel.getByRole('tab', { selected: true })).toHaveText(name === 'Nadia' ? 'Character sheets' : 'Sheets');
    await expect(panel.getByText('No variants yet')).toBeVisible();
    await panel.getByRole('button', { name: 'Add variant' }).click();
    const section = panel.getByTestId('variant-section');
    await expect(section).toHaveCount(1);
    await expect(section.getByRole('heading')).toHaveText('Variant 1');
    await expect(section.getByTestId('sheet-preview')).toHaveText('No sheet yet');
    await expect(section.getByRole('button', { name: 'Upload', exact: true })).toBeVisible();
    await expect(section.getByRole('button', { name: 'Generate with AI' })).toBeVisible();
    await expect(panel.getByText('Sheet rules', { exact: true })).toHaveCount(0); // the only chip this panel can draw
    expect((await sent(page)).find((c) => c.type === 'look.create')?.payload).toMatchObject({ name: 'Variant 1' });
    await expect(page.getByTestId('element-card').filter({ hasText: name }).locator('[data-part="badge"]')).toHaveText('No sheet');
  }
});

test('W13 live-seeded: Upload opens the Upload sheet panel; the fields form is on the Details tab only', async ({ page }) => {
  const panel = await openElement(page, 'Nadia');
  await panel.getByRole('button', { name: 'Add variant' }).click();
  await panel.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Upload sheet' })).toBeVisible();
  expect((await sent(page)).filter((c) => c.type === 'look.create')).toHaveLength(1);
  await expect(page.getByText('Save fields')).toHaveCount(0);
});

test('W13 live-seeded: Generate with AI opens the Generate panel and creates nothing more', async ({ page }) => {
  const panel = await openElement(page, 'Lantern');
  await panel.getByRole('button', { name: 'Add variant' }).click();
  await panel.getByRole('button', { name: 'Generate with AI' }).click();
  await expect(page.getByRole('dialog', { name: 'Generate sheet · Lantern · Variant 1' })).toBeVisible();
  expect((await sent(page)).map((c) => c.type)).toEqual(['look.create']);
});
