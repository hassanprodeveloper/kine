import { expect, test } from '@playwright/test';

// SK5 on the live-seeded Skills page (S6-T17): Import opens the folder picker, then sends one `skill.import {path}`.
// Cancel sends nothing; a refusal shows the spec 11 message as a k-banner.
test.use({ viewport: { width: 1440, height: 900 } });
type Cmd = { type: string; payload: unknown };
const cmds = (page: import('@playwright/test').Page, type: string) =>
  page.evaluate((t) => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === t), type);
const answer = (page: import('@playwright/test').Page, a: Record<string, unknown>) =>
  page.evaluate((x) => ((window as unknown as { __kineS6Answers: Record<string, unknown> }).__kineS6Answers = x), a);

test('SK5 Cancel in the picker sends nothing', async ({ page }) => {
  await page.goto('/?fixture=skills-list-editor&source=live');
  await answer(page, { 'app.pickDirectory': { path: null } });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect.poll(async () => (await cmds(page, 'app.pickDirectory')).length).toBe(1);
  expect(await cmds(page, 'skill.import')).toHaveLength(0);
  await expect(page.getByTestId('import-banner')).toHaveCount(0);
});

test('SK5 a picked folder sends one skill.import', async ({ page }) => {
  await page.goto('/?fixture=skills-list-editor&source=live');
  await answer(page, { 'app.pickDirectory': { path: '/home/u/.claude/skills/storyboard' } });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect.poll(async () => (await cmds(page, 'skill.import')).length).toBe(1);
  expect((await cmds(page, 'skill.import'))[0]?.payload).toEqual({ path: '/home/u/.claude/skills/storyboard' });
  await expect(page.getByTestId('import-banner')).toHaveCount(0);
});

test('SK5 a refusal shows the spec message as a banner', async ({ page }) => {
  await page.goto('/?fixture=skills-list-editor&source=live');
  await answer(page, {
    'app.pickDirectory': { path: '/x/bad' },
    'skill.import': { __refused: 'The folder has no SKILL.md', __code: 'skill_md_missing' },
  });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const b = page.getByTestId('import-banner');
  await expect(b).toHaveText('The folder has no SKILL.md');
  await expect(b).toHaveClass(/k-banner/);
});
