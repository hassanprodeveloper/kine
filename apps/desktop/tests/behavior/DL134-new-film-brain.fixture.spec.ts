import { expect, test, type Page } from '@playwright/test';

// DL-134 (2): the Brain row in the New film dialog's More options.
type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

const fill = async (page: Page) => {
  await page.goto('/?fixture=home-a-history&source=live');
  await page.locator('[data-shell="sidebar"]').getByRole('button', { name: 'New film' }).click();
  const dialog = page.getByRole('dialog', { name: 'New film' });
  await dialog.getByLabel('Film name').fill('Harbor Light');
  await dialog.locator('[data-type="drama"]').click();
  await dialog.locator('[data-style="noir"]').click();
  await dialog.getByRole('button', { name: 'More options' }).click();
  await expect(dialog.getByTestId('new-film-brain')).toHaveText('Claude Code · Opus · medium');
  return dialog;
};

test('DL134 an untouched Brain sends project.create without a brain key', async ({ page }) => {
  const dialog = await fill(page);
  await dialog.getByRole('button', { name: 'Create film' }).click();
  await expect.poll(async () => (await sent(page)).filter((c) => c.type === 'project.create').length).toBe(1);
  expect(Object.keys((await sent(page)).find((c) => c.type === 'project.create')!.payload)).not.toContain('brain');
});

test('DL134 Effort high in the Brain dialog is sent as brain', async ({ page }) => {
  const dialog = await fill(page);
  await dialog.getByRole('button', { name: 'Brain', exact: true }).click();
  const brain = page.getByRole('dialog', { name: 'Brain' });
  await brain.getByRole('button', { name: /Effort/ }).click();
  await page.getByRole('option', { name: 'high', exact: true }).click();
  await brain.getByRole('button', { name: 'Save' }).click();
  await expect(brain).toHaveCount(0);
  await expect(dialog.getByTestId('new-film-brain')).toHaveText('Claude Code · Opus · high');
  await dialog.getByRole('button', { name: 'Create film' }).click();
  await expect.poll(async () => (await sent(page)).filter((c) => c.type === 'project.create').length).toBe(1);
  expect((await sent(page)).find((c) => c.type === 'project.create')!.payload['brain']).toEqual({ backend: 'claude-cli', model: 'opus', effort: 'high' });
});
