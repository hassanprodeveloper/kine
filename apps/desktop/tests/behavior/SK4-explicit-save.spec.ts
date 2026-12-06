import { expect, test } from '@playwright/test';

// SK4 on the live-seeded Skills page: nothing is sent until Save skill; Cancel restores the saved values; Delete sends nothing before the
// confirmation; New skill validates the name inline and sends one `skill.save` for a valid one.
test.use({ viewport: { width: 1440, height: 900 } });
type Cmd = { type: string; payload: unknown };
const cmds = (page: import('@playwright/test').Page, type: string) => page.evaluate((t) => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === t), type);
const open = async (page: import('@playwright/test').Page, name: string) => {
  await page.goto('/?fixture=skills-list-editor&source=live');
  await page.locator(`[data-skill-row="${name}"]`).click();
};

test('SK4 editing sends nothing until Save skill; Cancel restores', async ({ page }) => {
  await open(page, 'Seedance prompt style');
  await expect(page.getByRole('complementary', { name: 'Edit skill' })).toBeVisible();
  const desc = page.getByLabel('Description');
  const was = await desc.inputValue();
  await desc.fill('changed');
  expect(await cmds(page, 'skill.save')).toHaveLength(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(desc).toHaveValue(was);
  expect(await cmds(page, 'skill.save')).toHaveLength(0);
  await desc.fill('changed');
  await page.getByRole('button', { name: 'Save skill' }).click();
  await expect.poll(async () => (await cmds(page, 'skill.save')).length).toBe(1);
  expect((await cmds(page, 'skill.save'))[0]?.payload).toMatchObject({ name: 'Seedance prompt style', description: 'changed' });
});

test('SK4 Delete asks first, then sends skill.delete', async ({ page }) => {
  await open(page, 'Seedance prompt style');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('alertdialog', { name: 'Delete Seedance prompt style?' })).toBeVisible();
  expect(await cmds(page, 'skill.delete')).toHaveLength(0);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  expect(await cmds(page, 'skill.delete')).toHaveLength(0);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(async () => (await cmds(page, 'skill.delete')).length).toBe(1);
});

test('SK4 New skill: invalid name shows name_format and sends nothing; a valid one sends one save', async ({ page }) => {
  await page.goto('/?fixture=skills-list-editor&source=live');
  await page.getByRole('button', { name: 'New skill' }).click();
  await expect(page.getByRole('complementary', { name: 'New skill' })).toBeVisible();
  await page.getByLabel('Name').fill('Bad Name');
  await page.getByLabel('Description').fill('A description');
  await page.getByRole('button', { name: 'Save skill' }).click();
  await expect(page.getByText('Name must be lowercase letters, digits and single hyphens, 1–64 chars')).toBeVisible();
  expect(await cmds(page, 'skill.save')).toHaveLength(0);
  await page.getByLabel('Name').fill('good-name');
  await page.getByLabel('Instructions').fill('Do the thing.');
  await page.getByRole('button', { name: 'Save skill' }).click();
  await expect.poll(async () => (await cmds(page, 'skill.save')).length).toBe(1);
  expect((await cmds(page, 'skill.save'))[0]?.payload).toEqual({ name: 'good-name', description: 'A description', instructions: 'Do the thing.' });
});
