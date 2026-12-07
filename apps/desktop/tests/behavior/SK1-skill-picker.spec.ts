import { expect, test } from '@playwright/test';

// SK1 on the picker specimen (S6-T25): trigger label with count, enabled skills only, one `skill.select` per toggle, keyboard, Esc, outside click.
test.use({ viewport: { width: 1000, height: 500 } });
type Cmd = { type: string; payload: unknown };
const cmds = (page: import('@playwright/test').Page) => page.evaluate(() => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === 'skill.select'));

test('SK1 the picker lists enabled skills, toggles with one command, and closes on Esc and outside click', async ({ page }) => {
  await page.goto('/?fixture=skills-picker');
  const lab = page.locator('[data-specimen="labelled"]');
  const trigger = lab.getByRole('button', { name: /Scenes skill/ });
  await expect(trigger).toHaveText('Scenes skill · 1');
  await trigger.click();
  // The kit menu is a popover on the page, named by its trigger (A-U5-T01-4).
  const items = page.getByRole('menuitemcheckbox');
  await expect(items).toHaveCount(4);
  await expect(page.getByRole('menuitemcheckbox', { name: 'Dialogue-free scenes' })).toHaveCount(0);
  await expect(page.getByRole('menuitemcheckbox', { name: 'Cinematic shot prompts' })).toHaveAttribute('aria-checked', 'true');
  // keyboard: ArrowDown from the first item moves; Enter toggles
  await items.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveText('Scenes skill · 2');
  const sent = await cmds(page);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.payload).toEqual({ projectId: 'p1', targetId: 'script-1', stepId: 'script.extract', names: ['Cinematic shot prompts', 'Seedance prompt style'] });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(page.getByRole('menu')).toHaveCount(1);
  await page.mouse.click(900, 400);
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('SK1 an empty list shows a disabled "No skills yet" and Manage skills', async ({ page }) => {
  await page.goto('/?fixture=skills-picker');
  const emp = page.locator('[data-specimen="empty"]');
  await emp.getByRole('button', { name: /Skills · 0/ }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: 'No skills yet' })).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('menuitem', { name: 'Manage skills' }).click();
  await expect(page.locator('output')).toHaveText('1');
});
