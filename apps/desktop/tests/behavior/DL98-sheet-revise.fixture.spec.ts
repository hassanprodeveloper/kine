import { expect, test, type Page } from '@playwright/test';

// DL-98 (headless, live-seeded `elements-tess`): Inspect shows the stubbed issues; ticking one and typing an instruction sends
// `sheet.revise` with the ticked issues folded into the instruction.
test.use({ viewport: { width: 1480, height: 1700 } });

const panel = (page: Page) => page.getByRole('complementary', { name: 'Element details' });
type Sent = { type: string; payload: Record<string, unknown> };
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent[] }).__kineFixtureCommands);

test('DL98 Inspect lists the issues; Revise sends the ticked issue and the instruction', async ({ page }) => {
  await page.goto('/?fixture=elements-tess&source=live');
  await expect(page.getByTestId('elements-node')).toBeAttached({ timeout: 15_000 });
  await page.getByTestId('elements-node').getByTestId('element-card').filter({ hasText: 'Tess' }).click();
  await expect(panel(page).locator('[data-panel="title"]')).toHaveText('Tess');
  await panel(page).getByRole('button', { name: 'Inspect', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: /Revise sheet/ });
  await expect(dialog.getByText('Claude is inspecting…').first()).toBeVisible();
  await expect(dialog.getByTestId('inspect-issue')).toHaveCount(2);
  await expect(dialog.getByTestId('inspect-issue').first()).toContainText('The jacket color differs between views.');
  await dialog.getByTestId('inspect-issue').first().getByRole('checkbox').check({ force: true }); // the kit's indicator covers the hidden input (as PV2)
  await dialog.getByLabel('What should change?').fill('Keep the jacket red');
  await dialog.getByRole('button', { name: 'Revise sheet' }).click();
  await expect(dialog).toHaveCount(0);
  const revise = (await sent(page)).filter((c) => c.type === 'sheet.revise');
  expect(revise).toHaveLength(1);
  expect(revise[0]?.payload).toMatchObject({ mode: 'revise', instruction: 'Keep the jacket red\n- character_inconsistency: The jacket color differs between views.' });
  expect(revise[0]?.payload).not.toHaveProperty('issueIds');
});
