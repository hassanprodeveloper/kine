import { expect, test } from '@playwright/test';
import { fillField } from './helpers/kit';
// `STUDIO_REPORT_TAKE_ID` of `src/renderer/fixtures/live/seed.ts` (ulid(2005)); spelled out because the behavior tsconfig has no JSX.
const STUDIO_REPORT_TAKE_ID = '01JFX000000000000000002005';

// DL-99 (S20-T11): a ready studio image on Home offers "Report issue"; it opens the report panel and sends
// take.reportIssue with that take's id (the live-seeded `home-a-history` fixture).
type Sent = { type: string; payload: unknown }[];
test.use({ viewport: { width: 1440, height: 1480 } });

test('DL99 report an issue on a ready studio image sends take.reportIssue with that take id', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const card = page.locator('.k-gen[data-state="ready"]').filter({ hasText: 'Harbour at dawn' });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole('button', { name: 'Report issue' }).click();
  const panel = page.getByTestId('report-issue');
  await expect(panel).toBeVisible();
  await fillField(page, 'What is wrong with this take?', 'Horizon is crooked');
  await panel.getByRole('button', { name: 'Analyse' }).click();
  await expect(panel.getByTestId('issue-list').getByRole('textbox', { name: 'Issue description' })).toHaveCount(1);
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
  const report = sent.find((c) => c.type === 'take.reportIssue');
  expect(report?.payload).toMatchObject({ takeId: STUDIO_REPORT_TAKE_ID, note: 'Horizon is crooked' });
  // the one seeded issue belongs to the g6 take, so the list above proves the reported id is that take's
  expect(sent.map((c) => c.type)).toContain('take.analyzeIssue');
});
