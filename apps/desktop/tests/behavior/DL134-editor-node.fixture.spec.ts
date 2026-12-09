import { expect, test } from '@playwright/test';

// DL-134 (W7): on the live-seeded canvas the Editor node is live: no planned frame, no "Planned" badge,
// Open editor is enabled when the film has clips and Tab reaches it. The static fixture still draws the planned node (A-E0-10).
test.use({ viewport: { width: 3528, height: 1560 } });

test('W7 live-seeded: the Editor node is live and Open editor is reachable by Tab', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const editor = page.getByTestId('editor-node');
  const open = editor.getByRole('button', { name: 'Open editor' });
  await expect(open).toBeEnabled({ timeout: 15_000 });
  await expect(editor).not.toContainText('Planned');
  await expect(editor.locator('[data-kind]')).not.toHaveAttribute('data-frame', 'planned');
  const film = page.getByTestId('film-node');
  await film.getByRole('button', { name: 'Export timeline' }).focus();
  // Tab through the canvas controls until the Editor button takes focus (other nodes may sit between).
  for (let i = 0; i < 60 && !(await open.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(open).toBeFocused();
  await expect(film.getByRole('button', { name: 'Export clips' })).toBeEnabled();
});
