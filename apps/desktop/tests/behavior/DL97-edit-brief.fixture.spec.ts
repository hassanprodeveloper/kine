import { expect, test } from '@playwright/test';

// DL-97 (3): the Film node's Edit brief opens the stored brief; a style change asks "Apply the new style to the film's look?"
// (Apply -> applyStyle true); a description-only change sends film.updateBrief with no confirm.
type Sent = { type: string; payload: unknown }[];
const sent = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

test('DL97 Edit brief shows the stored values and confirms a style change', async ({ page }) => {
  await page.goto('/?fixture=canvas-film-settings&source=live');
  await page.getByTestId('film-settings-node').getByRole('button', { name: 'Edit brief' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit brief' });
  await expect(dialog.getByLabel('Description (optional)')).toHaveValue('Two strangers on the last ferry.');
  await expect(dialog.locator('[data-type="drama"]')).toHaveAttribute('data-selected', 'true');
  await expect(dialog.locator('[data-style="cinematic_realism"]')).toHaveAttribute('data-selected', 'true');
  await dialog.locator('[data-style="noir"]').click();
  await dialog.getByRole('button', { name: 'Save brief' }).click();
  const confirm = page.getByRole('alertdialog', { name: "Apply the new style to the film's look?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Apply' }).click();
  const cmd = (await sent(page)).find((c) => c.type === 'film.updateBrief');
  expect(cmd?.payload).toMatchObject({ applyStyle: true, brief: { style: 'noir', type: 'drama' } });
});

test('DL97 Edit brief with only a description change sends no confirm', async ({ page }) => {
  await page.goto('/?fixture=canvas-film-settings&source=live');
  await page.getByTestId('film-settings-node').getByRole('button', { name: 'Edit brief' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit brief' });
  await dialog.getByLabel('Description (optional)').fill('Changed.');
  await dialog.getByRole('button', { name: 'Save brief' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const cmd = (await sent(page)).find((c) => c.type === 'film.updateBrief');
  expect(cmd?.payload).toMatchObject({ applyStyle: false, brief: { description: 'Changed.' } });
});

test('DL97 Escape closes the style confirm without sending and focus returns to Edit brief (G1)', async ({ page }) => {
  await page.goto('/?fixture=canvas-film-settings&source=live');
  await page.getByTestId('film-settings-node').getByRole('button', { name: 'Edit brief' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit brief' });
  await dialog.locator('[data-style="noir"]').click();
  await dialog.getByRole('button', { name: 'Save brief' }).click();
  const confirm = page.getByRole('alertdialog', { name: "Apply the new style to the film's look?" });
  await expect(confirm).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(page.getByTestId('film-settings-node').getByRole('button', { name: 'Edit brief' })).toBeFocused();
  expect((await sent(page)).find((c) => c.type === 'film.updateBrief')).toBeUndefined();
});
