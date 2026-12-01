import { expect, test, type Page } from '@playwright/test';

// O4 on the live-seeded Claude Code step (S6-T11, A-21): llm.detect runs when the step opens and on Check again only, never on a timer.
type Cmd = { type: string };
const detects = (page: Page) =>
  page.evaluate(() => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === 'llm.detect').length);

test('O4 one llm.detect on open, one per Check again, none on a timer', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?fixture=setup-a2-claude-code&source=live');
  await expect(page.getByText('Claude Code is not signed in')).toBeVisible();
  expect(await detects(page)).toBe(1);
  await page.clock.fastForward(10 * 60_000);
  await page.waitForTimeout(100);
  expect(await detects(page)).toBe(1);
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect.poll(() => detects(page)).toBe(2);
  await page.clock.fastForward(10 * 60_000);
  await page.waitForTimeout(100);
  expect(await detects(page)).toBe(2);
});
