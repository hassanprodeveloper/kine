import { expect, test } from '@playwright/test';

// DL-99 (1)–(4) UI on the live-seeded `report-issue` fixture: report on the ready video take sends take.reportIssue and
// take.analyzeIssue; the stubbed issues show; unticking one and Regenerate sends take.revise with the ticked ids.
type Sent = { type: string; payload: unknown }[];
test.use({ viewport: { width: 3528, height: 1560 } });

test('DL99 report on a take sends both commands, shows the issues and revises the ticked ones', async ({ page }) => {
  await page.goto('/?fixture=report-issue&source=live');
  const card = page.locator('[data-testid="generation-card"]:not(.k-vcard--waiting)').filter({ hasText: 'SH02' }).filter({ hasText: 'Ready' }).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Report issue' }).click();
  const panel = page.getByTestId('report-issue');
  await expect(panel).toBeVisible();
  await panel.getByLabel('What is wrong with this take?').fill('Ali looks different');
  await panel.getByRole('button', { name: 'Analyse' }).click();
  await expect(panel.getByText('Claude is looking at it…')).toBeVisible();
  const list = panel.getByTestId('issue-list');
  await expect(list.getByRole('textbox', { name: 'Issue description' })).toHaveCount(2);
  await expect(panel.getByText('About 12 credits')).toBeVisible();
  await expect(panel.getByText('A plain re-roll may be enough')).toBeVisible();
  const sent = (): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
  const types = (await sent()).map((c) => c.type);
  expect(types).toEqual(expect.arrayContaining(['take.reportIssue', 'take.analyzeIssue']));
  await list.getByRole('textbox', { name: 'Issue description' }).first().fill('Ali has a scar on the left cheek');
  await list.getByRole('checkbox').nth(1).uncheck();
  await panel.getByRole('button', { name: 'Regenerate' }).click();
  const revise = (await sent()).find((c) => c.type === 'take.revise');
  expect(revise?.payload).toMatchObject({ issueIds: ['01JFX000000000000000009101'], withLessons: true });
  expect((revise?.payload as { issueEdits?: unknown }).issueEdits).toEqual([{ issueId: '01JFX000000000000000009101', note: 'Ali has a scar on the left cheek' }]);
});
