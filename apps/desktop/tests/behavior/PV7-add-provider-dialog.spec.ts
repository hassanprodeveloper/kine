import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });
type Cmd = { type: string; payload: unknown };
const cmds = (page: Page, type: string) => page.evaluate((t) => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === t), type);
const answer = (page: Page, a: Record<string, unknown>) => page.evaluate((v) => ((window as unknown as { __kineS6Answers: Record<string, unknown> }).__kineS6Answers = v), a);

// PV7: Add provider opens the dialog; Test and save sends one command; a refusal keeps it open; Cancel sends nothing; focus goes in and back (G1).
test('PV7 Add provider: focus in, one command on Test and save, dialog closes when saved', async ({ page }) => {
  await page.goto('/?fixture=providers-add-dialog&source=live');
  const opener = page.getByRole('button', { name: 'Add provider' });
  await opener.focus();
  await opener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Choose a provider and paste its key. Kine tests it before saving.');
  await expect(dialog).toContainText('Only the last 4 characters are ever shown.');
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await dialog.getByLabel('MiniMax key').fill('sk-minimax-1234');
  expect(await cmds(page, 'provider.testAndSave')).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Test and save' }).click();
  await expect(dialog).toHaveCount(0);
  const sent = await cmds(page, 'provider.testAndSave');
  expect(sent).toHaveLength(1);
  expect(sent[0]?.payload).toEqual({ provider: 'minimax', value: 'sk-minimax-1234' });
  await expect(opener).toBeFocused();
});

test('PV7 a refused key keeps the dialog open with the reason', async ({ page }) => {
  await page.goto('/?fixture=providers-add-dialog&source=live');
  await page.getByRole('button', { name: 'Add provider' }).click();
  await answer(page, { 'provider.testAndSave': { __refused: 'MiniMax rejected this key.' } });
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('MiniMax key').fill('bad-key');
  await dialog.getByRole('button', { name: 'Test and save' }).click();
  await expect(dialog).toContainText('MiniMax rejected this key.');
  await expect(dialog.getByRole('button', { name: 'Test and save' })).toBeVisible();
  expect(await cmds(page, 'provider.testAndSave')).toHaveLength(1);
});

test('PV7 Cancel sends nothing and focus returns to the opener', async ({ page }) => {
  await page.goto('/?fixture=providers-add-dialog&source=live');
  const opener = page.getByRole('button', { name: 'Add provider' });
  await opener.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('MiniMax key').fill('abc');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await cmds(page, 'provider.testAndSave')).toHaveLength(0);
  await expect(opener).toBeFocused();
});
