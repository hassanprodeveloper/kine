import { expect, test, type Page } from '@playwright/test';

// DL-135 (FB2-T05): the Brain row's context state, the Context section and Reset context (fixture values, not measurements).
const URL = '/?fixture=canvas-film-settings&source=live';
type Sent = { type: string; payload: unknown }[];
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

test('DL135 the Context section shows the seeded values; Cancel sends nothing; Reset sends one brain.reset', async ({ page }) => {
  await page.goto(URL);
  const node = page.getByTestId('film-settings-node');
  const row = node.getByTestId('film-settings-brain');
  await expect(row).toHaveText('Claude Code · Opus · medium · Rebuilt: guide changed');
  const opener = node.getByRole('button', { name: 'Brain', exact: true });
  await opener.click();
  const d = page.getByRole('dialog', { name: 'Brain' });
  await expect(d.getByText('Context', { exact: true })).toBeVisible();
  for (const v of ['41,200', '82%', '118,000']) await expect(d.getByText(v, { exact: true })).toBeVisible();
  await expect(d.locator('dt', { hasText: 'Last cache hit' })).toBeVisible();
  const reset = d.getByRole('button', { name: 'Reset context' });
  await reset.click();
  const a = page.getByRole('alertdialog', { name: 'Reset context?' });
  await expect(a).toBeVisible();
  await a.getByRole('button', { name: 'Cancel' }).click();
  await expect(a).toHaveCount(0);
  expect((await sent(page)).filter((c) => c.type === 'brain.reset')).toHaveLength(0);
  await reset.click();
  await page.getByRole('alertdialog', { name: 'Reset context?' }).getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect((await sent(page)).filter((c) => c.type === 'brain.reset').map((c) => c.payload)).toEqual([{}]);
  await expect(row).toHaveText('Claude Code · Opus · medium · Reset');
  await expect(reset).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await expect(opener).toBeFocused();
});
