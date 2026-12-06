import { expect, test } from '@playwright/test';

// R2: before approval, the request and Claude's reply stay in the panel, changed fields show as chips, Undo is available.
// Only what reference/scene-review.html shows: sending a request and Undo need the engine (MIGRATION.md §6).
test.use({ viewport: { width: 1440, height: 1640 } });

test('R2 the Edit with Claude section keeps the request, the reply, the changed-field chips and Undo', async ({ page }) => {
  await page.goto('/?fixture=scene-review');
  const edit = page.getByRole('complementary', { name: 'Scene details' }).locator('[data-scene="edit"]');
  await expect(edit.getByText('Edit with Claude', { exact: true })).toBeVisible();
  await expect(edit.locator('[data-scene="request"]')).toHaveText('Move the engine failure to the start and make it rain.');
  const reply = edit.locator('[data-scene="reply"]');
  await expect(reply).toContainText('Updated the scene. The engine fails in the first line and the weather is rain.');
  await expect(reply.locator('[data-scene="chip"]')).toHaveText(['Scene text', 'Weather: rain']);
  await expect(reply.getByRole('button', { name: 'Undo' })).toBeEnabled();

  const box = edit.getByRole('textbox');
  await expect(box).toHaveAttribute('placeholder', 'Ask Claude to change this scene');
  await expect(box).toHaveValue('Give Mara a line about the radio.');
  await box.fill('Make it rain harder.');
  await expect(box).toHaveValue('Make it rain harder.');
  await expect(edit.getByRole('button', { name: 'Send' })).toBeEnabled();
  await expect(edit).toContainText('Claude can edit the text, characters, looks and location of this scene only.');
});
