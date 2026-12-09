import { expect, test } from '@playwright/test';

// DL-137 (4): the From Claude Code group on the Skills page: relevant rows with Hide, Not sorted yet, hidden with Show, Refresh.
test.use({ viewport: { width: 1440, height: 900 } });
type Cmd = { type: string; payload: unknown };
const sent = (page: import('@playwright/test').Page, type: string) =>
  page.evaluate((t) => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === t).map((c) => c.payload), type);

test('DL137 From Claude Code group sorts, hides and shows', async ({ page }) => {
  await page.goto('/?fixture=skills-from-claude&source=live');
  await expect(page.getByRole('heading', { name: 'From Claude Code' })).toBeVisible();
  expect(await sent(page, 'skill.scan')).toEqual([{}]);
  const grid = page.getByRole('grid', { name: 'From Claude Code' });
  await expect(grid.getByText('storyboard-helper')).toBeVisible();
  await expect(grid.getByText('shot-lens-notes')).toBeVisible();
  await expect(grid.getByText('fake-plugin')).toBeVisible();
  await expect(grid.getByText('tax-filing')).toHaveCount(0);
  await expect(grid.getByText('git-helper')).toHaveCount(0);
  await expect(page.locator('[data-skill-row="Cinematic shot prompts"]')).toBeVisible();

  await page.getByRole('button', { name: 'Not sorted yet (1)' }).click();
  await expect(page.getByText('mood-board')).toBeVisible();
  await page.getByRole('button', { name: '2 hidden' }).click();
  await expect(page.getByText('tax-filing')).toBeVisible();
  await expect(page.getByText('Accounting, not film work')).toBeVisible();
  await expect(page.getByText('Hidden by you')).toBeVisible();

  await page.getByRole('button', { name: 'Show tax-filing' }).click();
  await page.getByRole('button', { name: 'Show git-helper' }).click();
  await page.getByRole('button', { name: 'Hide storyboard-helper' }).click();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect.poll(() => sent(page, 'skill.setRelevance')).toEqual([
    { id: 'claude-code:tax-filing', override: 'show' },
    { id: 'claude-code:git-helper', override: null },
    { id: 'claude-code:storyboard-helper', override: 'hide' },
  ]);
  await expect.poll(() => sent(page, 'skill.scan')).toEqual([{}, { refresh: true }]);

  await page.getByRole('radio', { name: 'Yours' }).click();
  await expect(page.getByRole('heading', { name: 'From Claude Code' })).toHaveCount(0);
});
