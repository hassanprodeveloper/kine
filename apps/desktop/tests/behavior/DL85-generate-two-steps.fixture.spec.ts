import { expect, test, type Page } from '@playwright/test';
import { pickOption } from './helpers/kit';

// DL-85 (headless, live-seeded `elements-sarah`): "Generate with AI" on Sarah's Variant 1 opens "Generate sheet · Sarah · Variant 1" with a
// model select and a required description. "Generate prompt" shows the loader (the stub engine answers after a delay), then the prompt;
// closing and reopening while Claude writes keeps the loader and then shows the prompt; "Generate sheet" sends the chosen model.
test.use({ viewport: { width: 1480, height: 1700 } });

type Sent = { type: string; payload: Record<string, unknown> }[];
const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands).then((c) => c.filter((x) => x.type !== 'shot.preflight'));
const TITLE = 'Generate sheet · Sarah · Variant 1';

async function openDialog(page: Page, fresh: boolean) {
  if (fresh) {
    await page.goto('/?fixture=elements-sarah&source=live');
    await expect(page.getByTestId('elements-node')).toBeAttached({ timeout: 15_000 });
    await page.getByTestId('elements-node').getByTestId('element-card').filter({ hasText: 'Sarah' }).click();
  }
  const panel = page.getByRole('complementary', { name: 'Element details' });
  await panel.getByTestId('variant-section').nth(0).getByRole('button', { name: 'Generate with AI' }).click();
  const dialog = page.getByRole('dialog', { name: TITLE });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('DL85 an empty description disables both buttons; there is no name field', async ({ page }) => {
  const dialog = await openDialog(page, true);
  await expect(dialog.getByLabel('Look name')).toHaveCount(0);
  await expect(dialog.getByLabel('Variant name')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Generate prompt' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Generate sheet' })).toBeDisabled();
  await dialog.getByLabel('Describe the look').fill('Torn jacket');
  await expect(dialog.getByRole('button', { name: 'Generate prompt' })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: 'Generate sheet' })).toBeDisabled();
});

test('DL85 Generate prompt shows the loader, then the prompt', async ({ page }) => {
  const dialog = await openDialog(page, true);
  await dialog.getByLabel('Describe the look').fill('Torn jacket');
  await dialog.getByRole('button', { name: 'Generate prompt' }).click();
  await expect(dialog.getByPlaceholder('Claude is writing the prompt…')).toBeVisible();
  await expect(dialog.locator('[role=progressbar][data-indeterminate]')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Generate prompt' })).toBeDisabled();
  await expect(dialog.getByLabel('Sheet prompt')).toHaveValue('Fixture sheet prompt written by Claude.');
  await expect(dialog.locator('[role=progressbar][data-indeterminate]')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Generate sheet' })).toBeEnabled();
  expect((await sent(page)).map((c) => c.type)).toEqual(['sheet.writePrompt']);
});

test('DL85 closing and reopening while Claude writes keeps the loader, then shows the prompt', async ({ page }) => {
  const dialog = await openDialog(page, true);
  await dialog.getByLabel('Describe the look').fill('Torn jacket');
  await dialog.getByRole('button', { name: 'Generate prompt' }).click();
  await expect(dialog.locator('[role=progressbar][data-indeterminate]')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  const again = await openDialog(page, false);
  await expect(again.getByLabel('Describe the look')).toHaveValue('Torn jacket');
  await expect(again.getByPlaceholder('Claude is writing the prompt…')).toBeVisible();
  await expect(again.getByLabel('Sheet prompt')).toHaveValue('Fixture sheet prompt written by Claude.');
  expect((await sent(page)).filter((c) => c.type === 'sheet.writePrompt')).toHaveLength(1);
});

test('DL85 Generate sheet sends the chosen model and the prompt, then closes', async ({ page }) => {
  const dialog = await openDialog(page, true);
  await dialog.getByRole('button', { name: /Model/ }).click();
  await pickOption(page.getByRole('listbox', { name: 'Model' }), 'Nano Banana');
  await dialog.getByLabel('Describe the look').fill('Torn jacket');
  await dialog.getByRole('button', { name: 'Generate prompt' }).click();
  await expect(dialog.getByLabel('Sheet prompt')).toHaveValue('Fixture sheet prompt written by Claude.');
  await dialog.getByLabel('Sheet prompt').fill('Edited prompt');
  await dialog.getByRole('button', { name: 'Generate sheet' }).click();
  await expect(dialog).toHaveCount(0);
  const cmds = await sent(page);
  expect(cmds.map((c) => c.type)).toEqual(['sheet.writePrompt', 'sheet.generate']);
  expect(cmds[0]!.payload).toMatchObject({ modelId: 'nano-banana', description: 'Torn jacket' });
  expect(cmds[1]!.payload).toMatchObject({ modelId: 'nano-banana', prompt: 'Edited prompt', lookId: cmds[0]!.payload['lookId'] });
});
