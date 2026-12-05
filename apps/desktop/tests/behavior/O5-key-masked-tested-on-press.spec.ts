import { expect, test } from '@playwright/test';

// O5 on the live-seeded Providers step (S6-T12): a saved key shows only its last four, and a key is tested only when Test key is pressed.
const commands = (page: import('@playwright/test').Page) =>
  page.evaluate(() => ((window as unknown as { __kineFixtureCommands: { type: string; payload: unknown }[] }).__kineFixtureCommands ?? []).map((c) => ({ type: c.type, payload: c.payload })));

test('O5 saved keys show the last four only and nothing is tested on open', async ({ page }) => {
  await page.goto('/?fixture=setup-a3-providers&source=live');
  await expect(page.getByLabel('BytePlus key', { exact: true })).toHaveValue('••••••••••••a91f');
  await expect(page.getByLabel('MiniMax key', { exact: true })).toHaveValue('••••••••••••3c07');
  await expect(page.locator('[data-provider="byteplus"]').getByText('Ends in a91f. Tested just now.')).toBeVisible();
  await expect(page.getByTestId('connected-count')).toHaveText('1 of 3 connected');
  await page.waitForTimeout(500);
  expect((await commands(page)).filter((c) => c.type.startsWith('provider.'))).toEqual([]);
});

test('O5 a pasted key is tested once, on Test key, through provider.testAndSave', async ({ page }) => {
  await page.goto('/?fixture=setup-a3-providers&source=live');
  const field = page.getByLabel('Kling key', { exact: true });
  await field.fill('kling-key-123456');
  await page.waitForTimeout(300);
  expect((await commands(page)).filter((c) => c.type.startsWith('provider.'))).toEqual([]);
  await page.locator('[data-provider="kling"]').getByRole('button', { name: 'Test key' }).click();
  await expect.poll(async () => (await commands(page)).filter((c) => c.type === 'provider.testAndSave')).toEqual([
    { type: 'provider.testAndSave', payload: { provider: 'kling', value: 'kling-key-123456' } },
  ]);
  await expect(field).toHaveValue('');
});
