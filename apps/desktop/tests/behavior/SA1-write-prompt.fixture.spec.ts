import { expect, test, type Page } from '@playwright/test';

// SA1-T02 (DL-131 (1)): the shot inspector's "Write prompt". The seeded card is S02's not-generated shot (A-SA1-T02-1).
const section = (page: Page, title: string) => page.locator('[data-part="section"]').filter({ has: page.getByText(title, { exact: true }) });

test('a shot with no spec offers Write prompt; pressing it fills Next prompt and removes the buttons', async ({ page }) => {
  await page.goto('/?fixture=shot-write-prompt&source=live');
  const prompt = section(page, 'Prompt');
  await expect(prompt.getByText('No prompt yet')).toBeVisible({ timeout: 15_000 });
  await prompt.getByRole('button', { name: 'Write prompt', exact: true }).press('Enter');
  await expect(page.getByTestId('prompt-box').filter({ hasText: 'Medium shot. Ali walks to the rail.' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Write prompt', exact: true })).toHaveCount(0);
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Array<{ type: string; payload: unknown; stream: string }> }).__kineFixtureCommands.filter((c) => c.type === 'shot.writePrompts'));
  expect(sent).toHaveLength(1);
  expect(Object.keys(sent[0]!.payload as object).sort()).toEqual(['sceneId', 'shotIds']);
});

test('a shot with a spec shows the No take yet text and no button', async ({ page }) => {
  await page.goto('/?fixture=shot-write-prompt-spec&source=live');
  await expect(section(page, 'Prompt').getByText('No take yet; Generate sends the Next prompt below')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Write prompt', exact: true })).toHaveCount(0);
});

test('a failing stub shows the error and keeps the button', async ({ page }) => {
  await page.goto('/?fixture=shot-write-prompt&source=live&fail=writePrompts');
  const prompt = section(page, 'Prompt');
  await prompt.getByRole('button', { name: 'Write prompt', exact: true }).press('Enter');
  await expect(prompt.getByRole('alert')).toContainText('Claude could not write the prompt', { timeout: 15_000 });
  await expect(prompt.getByRole('button', { name: 'Write prompt', exact: true })).toBeVisible();
});
