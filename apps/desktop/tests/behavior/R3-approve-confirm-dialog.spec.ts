import { expect, test } from '@playwright/test';

// R3: Approve scene opens the confirmation dialog stating approval cannot be undone. Confirm approves; cancel changes nothing.
// Copy from reference/scene-approve-confirm.html.
test.use({ viewport: { width: 1440, height: 1640 } });

const TEXT =
  "Approving locks the scene text, characters, looks and location. You can't unapprove or edit the scene afterwards. Approving does not start any generation.";

test('R3 Approve scene opens the irreversible confirmation; Cancel changes nothing; Approve scene approves', async ({ page }) => {
  await page.goto('/?fixture=scene-review');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  const dialog = page.getByRole('alertdialog', { name: 'Approve S05 · Night crossing?' });
  await expect(dialog).toHaveCount(0);

  await panel.getByRole('button', { name: 'Approve scene' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(TEXT, { exact: true })).toBeVisible();
  await expect(dialog).toContainText('Next: Generate videos opens the Shots node for this scene.');
  await expect(dialog.getByRole('button')).toHaveText(['Cancel', 'Approve scene']);

  const before = await panel.innerText();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await panel.innerText()).toBe(before);
  await expect(panel.locator('.k-inspector__head .k-badge')).toHaveText('Not approved');

  await panel.getByRole('button', { name: 'Approve scene' }).click();
  await dialog.getByRole('button', { name: 'Approve scene' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(panel.locator('.k-inspector__head .k-badge')).toHaveText('Approved');
  await expect(panel.getByRole('button', { name: 'Approve scene' })).toHaveCount(0);
});
