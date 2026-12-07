import { expect, test } from '@playwright/test';

// DL-137 (5): Add to Kine per row, Add all relevant, Added / Update available badges, refusal messages.
test.use({ viewport: { width: 1440, height: 900 } });
type Cmd = { type: string; payload: unknown };
const sent = (page: import('@playwright/test').Page, type: string) =>
  page.evaluate((t) => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === t).map((c) => c.payload), type);

test('DL137 Add to Kine sends one command per click; shot-lens-notes shows Added and Update available', async ({ page }) => {
  await page.goto('/?fixture=skills-from-claude&source=live');
  await expect(page.getByRole('heading', { name: 'From Claude Code' })).toBeVisible();
  const grid = page.getByRole('grid', { name: 'From Claude Code' });
  const lens = grid.locator('[data-claude-skill="shot-lens-notes"]');
  await expect(lens.getByText('Added', { exact: true })).toBeVisible();
  await expect(lens.getByText('Update available')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add shot-lens-notes to Kine' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add storyboard-helper to Kine' }).click();
  await expect.poll(() => sent(page, 'skill.addFromClaude')).toEqual([{ ids: ['claude-code:storyboard-helper'] }]);

  await page.getByRole('button', { name: 'Add all relevant' }).click();
  await expect.poll(() => sent(page, 'skill.addFromClaude')).toEqual([
    { ids: ['claude-code:storyboard-helper'] },
    { ids: ['claude-code:storyboard-helper'] },
  ]);
});

test('DL137 a refused add shows the 11 §4 message under the row', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __kineS6Answers: Record<string, unknown> }).__kineS6Answers = {
      'skill.addFromClaude': { added: [], refused: [{ id: 'claude-code:storyboard-helper', name: 'storyboard-helper', code: 'name_taken' }] },
    };
  });
  await page.goto('/?fixture=skills-from-claude&source=live');
  await page.getByRole('button', { name: 'Add storyboard-helper to Kine' }).click();
  await expect(page.getByText('A skill with this name already exists')).toBeVisible();
});
