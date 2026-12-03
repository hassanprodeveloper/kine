import { expect, test } from '@playwright/test';

// SK2 (edit part): a built-in opens read-only with Duplicate and no Save skill or Delete; Duplicate sends one `skill.duplicate`.
test.use({ viewport: { width: 1440, height: 900 } });
type Cmd = { type: string; payload: unknown };

test('SK2 built-in opens read-only with Duplicate', async ({ page }) => {
  await page.goto('/?fixture=skills-list-editor&source=live');
  await page.locator('[data-skill-row="Cinematic shot prompts"]').click();
  await expect(page.getByLabel('Name')).toHaveAttribute('readonly', '');
  await expect(page.getByLabel('Instructions')).toHaveAttribute('readonly', '');
  await expect(page.getByRole('button', { name: 'Save skill' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect.poll(() => page.evaluate(() => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === 'skill.duplicate').length)).toBe(1);
});
