import { expect, test, type Page } from '@playwright/test';

// W13 on the live-seeded canvas-node-spec (S2-T17, S8-T05): an element with no sheet draws (in the Element panel's Looks tab, opened from its card, DL-71) "No sheet yet" and both choices, Upload
// and Generate with AI, in place of the image. Until S4 the two choices open today's flows: Upload opens the Upload sheet panel (S4-T02,
// the variant is made by `sheet.upload` on Add); Generate with AI opens the Generate panel (S4-T04, nothing is created until Generate sheet).
test.use({ viewport: { width: 1480, height: 1700 } });

/** Opens the Element panel from the subject's card on the Elements node. */
const openElement = async (page: Page, name: string) => {
  await page.goto('/?fixture=canvas-node-spec&source=live');
  await page.getByTestId('element-card').filter({ hasText: name }).click();
  const panel = page.getByRole('complementary', { name: 'Element details' });
  await expect(panel.locator('.k-inspector__title')).toHaveText(name);
  return panel;
};

type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

const NODES = ['Nadia', 'Lantern', 'Customs'];

test('W13 live-seeded: the three empty elements show No sheet yet and both choices on the Looks tab', async ({ page }) => {
  for (const name of NODES) {
    const panel = await openElement(page, name);
    await expect(panel.locator('.k-seg__item--on')).toHaveText('Looks');
    await expect(panel.locator('.k-well--empty')).toHaveText('No sheet yet');
    await expect(panel.getByRole('button', { name: 'Upload' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Generate with AI' })).toBeVisible();
    await expect(panel.locator('.k-mini')).toHaveCount(0);
    await expect(panel.getByText('One image per variant.')).toBeVisible();
    await expect(page.getByTestId('element-card').filter({ hasText: name }).locator('.k-badge')).toHaveText('No sheet');
  }
});

test('W13 live-seeded: Upload opens the Upload sheet panel; the fields form is on the Details tab only', async ({ page }) => {
  const panel = await openElement(page, 'Nadia');
  await panel.getByRole('button', { name: 'Upload' }).click();
  await expect(page.getByRole('dialog', { name: 'Upload sheet' })).toBeVisible();
  expect((await sent(page)).map((c) => c.type)).not.toContain('look.create');
  await expect(page.getByText('Save fields')).toHaveCount(0);
});

test('W13 live-seeded: Generate with AI opens the Generate panel and creates nothing yet', async ({ page }) => {
  const panel = await openElement(page, 'Lantern');
  await panel.getByRole('button', { name: 'Generate with AI' }).click();
  await expect(page.getByRole('dialog', { name: 'New variant · Lantern' })).toBeVisible();
  expect(await sent(page)).toEqual([]);
});
