import { expect, test } from '@playwright/test';

// SK1, SK3, W12 on the chips specimen (S6-T28): the Generate sheet panel Skills row shows one `k-mini--on` per selected skill, opens the menu, and
// toggling sends one `skill.select` with the sheet node id and `sheet.writePrompt`.
test.use({ viewport: { width: 1000, height: 500 } });
type Cmd = { type: string; payload: unknown };

test('SK1 the chips row opens the menu and a toggle sends one skill.select for the sheet node', async ({ page }) => {
  await page.goto('/?fixture=skills-picker');
  const row = page.locator('[data-specimen="chips"]');
  await expect(row.locator('.k-mini--on')).toHaveCount(1);
  await row.getByRole('button', { name: 'Skills' }).click();
  const items = page.getByRole('menuitemcheckbox');
  await items.nth(1).click();
  await expect(row.locator('.k-mini--on')).toHaveCount(2);
  const sent = await page.evaluate(() => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === 'skill.select'));
  expect(sent).toHaveLength(1);
  expect(sent[0]?.payload).toMatchObject({ projectId: 'p1', targetId: 'sheet-1', stepId: 'sheet.writePrompt' });
});
