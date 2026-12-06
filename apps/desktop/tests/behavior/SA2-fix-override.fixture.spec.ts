import { expect, test, type Page } from '@playwright/test';

// SA2-T03 (DL-131 (4)) on the live-seeded `shot-fix-override` fixture (SH03 of S02: a custom prompt containing "cool"): Fix
// returns an overrideProposal; the AlertDialog asks "Replace your custom prompt?". Cancel and Escape keep the prompt and the
// Edited badge; Replace sends shot.update {prompt} and Next prompt shows the proposal, still Edited; a multi_cut refusal stays in the dialog.
test.use({ viewport: { width: 3528, height: 1560 } });

type Sent = { type: string; payload: { prompt?: string; shotId?: string } }[];
const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
const ORIGINAL = 'A cool, nice crossing.';
const PROPOSAL = 'A cool, nice crossing at dusk.';

async function open(page: Page, fixture: string) {
  await page.goto(`/?fixture=${fixture}&source=live`);
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.getByText('"cool" is vague; say what is seen.').first()).toBeVisible({ timeout: 15_000 });
  const fix = inspector.getByTestId('shot-issues').getByRole('listitem').filter({ hasText: '"cool"' }).getByRole('button', { name: 'Fix' });
  await fix.click();
  const dialog = page.getByRole('alertdialog', { name: 'Replace your custom prompt?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('override-proposal')).toHaveText(PROPOSAL);
  return { inspector, dialog, fix };
}

test('SA2 Cancel keeps the custom prompt and the Edited badge', async ({ page }) => {
  const { inspector, dialog, fix } = await open(page, 'shot-fix-override');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(inspector.getByText(ORIGINAL, { exact: true })).toBeVisible();
  await expect(inspector.getByText('Edited')).toBeVisible();
  await expect(fix).toBeFocused();
  expect((await sent(page)).filter((c) => c.type === 'shot.update')).toHaveLength(0);
});

test('SA2 Escape cancels and focus returns to the Fix button', async ({ page }) => {
  const { inspector, dialog, fix } = await open(page, 'shot-fix-override');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(inspector.getByText(ORIGINAL, { exact: true })).toBeVisible();
  await expect(fix).toBeFocused();
  expect((await sent(page)).filter((c) => c.type === 'shot.update')).toHaveLength(0);
});

test('SA2 Replace updates Next prompt and keeps the Edited badge', async ({ page }) => {
  const { inspector, dialog } = await open(page, 'shot-fix-override');
  await dialog.getByRole('button', { name: 'Replace' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(inspector.getByText(PROPOSAL, { exact: true })).toBeVisible();
  await expect(inspector.getByText('Edited')).toBeVisible();
  const update = (await sent(page)).filter((c) => c.type === 'shot.update');
  expect(update).toHaveLength(1);
  expect(update[0]!.payload.prompt).toBe(PROPOSAL);
});

test('SA2 a multi_cut refusal shows in the dialog, which stays open', async ({ page }) => {
  const { dialog } = await open(page, 'shot-fix-override-refused');
  await dialog.getByRole('button', { name: 'Replace' }).click();
  await expect(dialog.getByRole('alert')).toContainText('multi_cut:');
  await expect(dialog).toBeVisible();
});
