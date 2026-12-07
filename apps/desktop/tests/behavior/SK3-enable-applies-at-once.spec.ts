import { expect, test } from '@playwright/test';

// SK3 on the live-seeded Skills page (S6-T15): a switch sends one `skill.setEnabled` and the row updates at once, with no Save.
test.use({ viewport: { width: 1440, height: 900 } });
type Cmd = { type: string; payload: unknown };
const cmdsOf = (page: import('@playwright/test').Page, type: string) => page.evaluate((t) => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === t), type);
const cmds = (page: import('@playwright/test').Page) => cmdsOf(page, 'skill.setEnabled');

test('SK3 the switch sends one command per press and flips the row at once', async ({ page }) => {
  await page.goto('/?fixture=skills-list-editor&source=live');
  const sw = page.getByRole('switch', { name: 'Use Dialogue-free scenes' });
  await expect(sw).not.toBeChecked();
  await sw.click({ force: true }); // the kit's visual track covers the hidden input
  await expect(sw).toBeChecked();
  let sent = await cmds(page);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.payload).toEqual({ name: 'Dialogue-free scenes', enabled: true });
  await page.getByRole('switch', { name: 'Use Cinematic shot prompts' }).click({ force: true });
  await expect(page.getByRole('switch', { name: 'Use Cinematic shot prompts' })).not.toBeChecked();
  sent = await cmds(page);
  expect(sent).toHaveLength(2);
  expect(sent[1]?.payload).toEqual({ name: 'Cinematic shot prompts', enabled: false });
  expect(await cmdsOf(page, 'skill.save')).toHaveLength(0); // A-78: the editor panel's Save skill button is on the page now (S6-T30)
});
