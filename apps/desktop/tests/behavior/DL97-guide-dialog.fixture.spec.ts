import { expect, test } from '@playwright/test';

// DL-97 (4): the Film node shows the guide state, Guide opens the guide with its six headings, Edit and Save send
// film.updateGuide, and a refusal shows its message under the field.
type Sent = { type: string; payload: unknown }[];
const sent = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
const HEADINGS = ['Film', 'Visual style', 'Writing scripts', 'Prompting characters', 'Prompting scenes and shots', 'Do not'];

test('DL97 the Film node shows Guide: Basic and Guide opens the six headings', async ({ page }) => {
  await page.goto('/?fixture=canvas-film-settings&source=live');
  await expect(page.getByTestId('film-settings-guide-state')).toContainText('Guide: Basic');
  await page.getByTestId('film-settings-node').getByRole('button', { name: 'Guide', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Film guide' });
  for (const h of HEADINGS) await expect(dialog.getByTestId('guide-text')).toContainText(`## ${h}`);
});

test('DL97 Edit and Save send film.updateGuide', async ({ page }) => {
  await page.goto('/?fixture=canvas-film-settings&source=live');
  await page.getByTestId('film-settings-node').getByRole('button', { name: 'Guide', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Film guide' });
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel('Film guide').fill('# Film guide\n## Film\nMine.');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByTestId('guide-text')).toContainText('Mine.');
  const cmd = (await sent(page)).find((c) => c.type === 'film.updateGuide');
  expect(cmd?.payload).toEqual({ markdown: '# Film guide\n## Film\nMine.' });
  await expect(page.getByTestId('film-settings-guide-state')).toContainText('Guide: Ready');
});

test('DL97 a refused guide shows its message under the field', async ({ page }) => {
  await page.goto('/?fixture=canvas-film-settings&source=live');
  await page.getByTestId('film-settings-node').getByRole('button', { name: 'Guide', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Film guide' });
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel('Film guide').fill('   ');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toContainText('The guide cannot be saved');
  await expect(dialog.getByLabel('Film guide')).toBeVisible();
});
