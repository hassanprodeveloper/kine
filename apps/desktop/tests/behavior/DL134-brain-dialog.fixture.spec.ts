import { expect, test, type Page } from '@playwright/test';

// DL-134 (2): the Brain row and dialog on the Film settings node.
const URL = '/?fixture=canvas-film-settings&source=live';
type Sent = { type: string; payload: unknown }[];
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

test('DL134 the node shows the Brain row; Sonnet + Save sends one film.setBrain and the row updates', async ({ page }) => {
  await page.goto(URL);
  const node = page.getByTestId('film-settings-node');
  await expect(node.getByTestId('film-settings-brain')).toHaveText(/Claude Code · Opus · medium/);
  const brain = node.getByRole('button', { name: 'Brain', exact: true });
  await brain.focus();
  await page.keyboard.press('Enter');
  const d = page.getByRole('dialog', { name: 'Brain' });
  await expect(d).toBeVisible();
  for (const n of [/Provider/, /Model/, /Effort/]) await expect(d.getByRole('button', { name: n })).toBeVisible();
  await expect(d.getByText('Steps with their own effort keep it')).toBeVisible();
  await d.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('option', { name: 'Sonnet', exact: true }).click();
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(d).toHaveCount(0);
  expect((await sent(page)).filter((c) => c.type === 'film.setBrain').map((c) => c.payload)).toEqual([{ model: 'sonnet' }]);
  await expect(node.getByTestId('film-settings-brain')).toHaveText(/Claude Code · Sonnet · medium/);
  await brain.click();
  await expect(page.getByRole('dialog', { name: 'Brain' }).getByRole('button', { name: /Model/ })).toContainText('Sonnet');
});

test('DL134 Escape closes the Brain dialog with focus back on the Brain button', async ({ page }) => {
  await page.goto(URL);
  const brain = page.getByTestId('film-settings-node').getByRole('button', { name: 'Brain', exact: true });
  await brain.focus();
  await page.keyboard.press('Enter');
  const d = page.getByRole('dialog', { name: 'Brain' });
  await expect(d).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await expect(brain).toBeFocused();
});
