import { expect, test } from '@playwright/test';

// A-U5-T02-5 (DECISIONS U5-T02 (g)): the kit TooltipTrigger is accepted as is on a disabled canvas Undo, with no hover span.
// This pins what the kit does: hovering the disabled Undo opens no tooltip (headless hover opens none on an enabled tool either,
// see A-U5-T02-3), and keyboard focus skips it, so the disabled tool shows no tooltip. Its tooltip would hold only label and keys.
test('DL87 hovering a disabled Undo opens no tooltip (kit behavior, A-U5-T02-5)', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const undo = page.getByRole('toolbar', { name: 'Canvas tools' }).getByRole('button', { name: 'Undo' });
  await expect(undo).toBeDisabled({ timeout: 15_000 });
  await undo.hover({ force: true });
  await page.waitForTimeout(2000);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
});
