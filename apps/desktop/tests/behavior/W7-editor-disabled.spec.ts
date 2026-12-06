import { expect, test } from '@playwright/test';

// W7 on the live-seeded canvas: the Video editor node is planned (dashed, "Planned · v1.1"), its Open editor button is disabled
// and skipped by Tab, while every other control stays reachable.
test.use({ viewport: { width: 3528, height: 1560 } });

test('W7 live-seeded: Open editor is disabled, the node is planned, and Tab skips only it', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const editor = page.getByTestId('editor-node');
  await expect(editor).toContainText('Planned · v1.1');
  await expect(editor.locator('[data-kind]')).toHaveAttribute('data-frame', 'planned');
  const open = editor.getByRole('button', { name: 'Open editor' });
  await expect(open).toBeDisabled();
  const film = page.getByTestId('film-node');
  await film.getByRole('button', { name: 'Export timeline' }).focus();
  await page.keyboard.press('Tab');
  await expect(open).not.toBeFocused();
  // The Film footer buttons are not skipped.
  await expect(film.getByRole('button', { name: 'Export clips' })).toBeEnabled();
  await expect(film.getByRole('button', { name: 'Export timeline' })).toBeEnabled();
});
