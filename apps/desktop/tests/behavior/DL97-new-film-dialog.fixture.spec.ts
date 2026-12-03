import { expect, test } from '@playwright/test';

// DL-97 (3): the sidebar + opens the New film dialog; Create film needs a name, type and style; Other and Custom show a
// text field; Create sends `project.create` with the brief and opens the film.
type Sent = { type: string; payload: unknown }[];

test('DL97 New film dialog gates Create film and sends the brief', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  await page.locator('[data-shell="sidebar"]').getByRole('button', { name: 'New film' }).click();
  const dialog = page.getByRole('dialog', { name: 'New film' });
  await expect(dialog).toBeVisible();
  const create = dialog.getByRole('button', { name: 'Create film' });
  await expect(create).toBeDisabled();
  await dialog.getByLabel('Film name').fill('  Harbor Light ');
  await expect(create).toBeDisabled();
  await dialog.locator('[data-type="other"]').click();
  await expect(dialog.getByLabel('Describe the film type')).toBeVisible();
  await expect(create).toBeDisabled();
  await dialog.getByLabel('Describe the film type').fill('lighthouse diary');
  await dialog.locator('[data-style="custom"]').click();
  await expect(dialog.getByLabel('Describe the visual style')).toBeVisible();
  await dialog.getByLabel('Describe the visual style').fill('chalk on slate');
  await expect(create).toBeEnabled();
  await create.click();
  await expect(dialog).toBeHidden();
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
  const made = sent.find((c) => c.type === 'project.create');
  expect(made?.payload).toEqual({
    name: 'Harbor Light',
    brief: { type: 'other', typeOther: 'lighthouse diary', style: 'custom', styleCustom: 'chalk on slate', aspectRatio: '16:9', tone: [], length: 'short' },
  });
  expect(sent.some((c) => c.type === 'project.open')).toBe(true);
});
