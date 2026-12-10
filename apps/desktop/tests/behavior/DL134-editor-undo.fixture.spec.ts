import { expect, test } from '@playwright/test';

// DL-134 E3-T01b: Undo and Redo in the editor toolbar. Edit-and-undo flows are asserted by E3-T02b and E3-T03b once operations exist.
test.use({ viewport: { width: 1440, height: 900 } });

test('Undo and Redo sit in the Editor toolbar, disabled and ⌘Z saves nothing', async ({ page }) => {
  await page.goto('/?fixture=editor-film&source=live');
  const region = page.getByRole('region', { name: 'Video editor' });
  const timeline = region.getByRole('region', { name: 'Timeline' });
  const clips = timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ });
  await expect(clips.first()).toBeVisible({ timeout: 15_000 });
  const bar = region.getByRole('toolbar', { name: 'Editor' });
  const undo = bar.getByRole('button', { name: 'Undo' });
  const redo = bar.getByRole('button', { name: 'Redo' });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();

  await clips.first().focus();
  await page.keyboard.press('Meta+z');
  await page.keyboard.press('Control+z');
  const saves = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Array<{ type: string }> }).__kineFixtureCommands.filter((c) => c.type === 'editor.save').length);
  expect(saves).toBe(0);

  // A disabled kit button leaves the Tab order (A-E3-T01b-1); the enabled-state Tab stop is asserted with the first edit operation (E3-T02b).
  await expect(bar.getByRole('button', { name: 'Undo' })).toHaveAttribute('data-disabled', 'true');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
