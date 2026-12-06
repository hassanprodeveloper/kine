import { expect, test } from '@playwright/test';

// W21 (S4-T10): nothing generates by itself. Opening the canvas, selecting a card and reading the Shots node's footer send
// no command, so no take, attempt or job exists until Generate / Generate drafts is pressed (C13). The command itself
// (script order, limiter, chained waiters skipped, draft 480p) is covered by core's shots/generate-drafts.test.ts.
type Win = { __kineFixtureCommands: { type?: string }[] };

test.use({ viewport: { width: 3528, height: 1560 } });

test('W21 live-seeded: opening and selecting submit nothing', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.getByTestId('shots-node').first()).toBeVisible();
  await page.locator('[data-card-state]', { hasText: 'SH02' }).first().click();
  const sent = await page.evaluate(() => (window as unknown as Win).__kineFixtureCommands);
  expect(sent.filter((c) => c.type === 'card.generate' || c.type === 'shots.generateDrafts')).toEqual([]);
});
