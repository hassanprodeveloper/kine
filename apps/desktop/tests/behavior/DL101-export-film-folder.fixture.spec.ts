import { expect, test } from '@playwright/test';

// DL-101 (4): the film row menu offers "Export film folder…"; it opens the folder picker, then copies the film there.
type Sent = { type: string; payload: unknown }[];

test('DL101 Export film folder… asks for a folder, then sends project.exportFolder', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const side = page.locator('[data-shell="sidebar"]');
  const row = side.locator('[data-film-id]').first();
  const id = await row.getAttribute('data-film-id');
  await side.getByRole('row').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Export film folder…' }).click();
  await expect.poll(async () => (await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands)).map((c) => c.type)).toEqual(['export.chooseDestination', 'project.exportFolder']);
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
  expect(sent[1]?.payload).toEqual({ projectId: id, destination: '/Users/me/Exports' });
});
