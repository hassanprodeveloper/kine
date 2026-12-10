import { expect, test, type Page } from '@playwright/test';

// DL-134 (4), E2-T04: edited clips get offers (swap, remove) instead of silent changes; "Rebuild from canvas" confirms with the list of changes.
test.use({ viewport: { width: 1440, height: 900 } });

const sent = (page: Page) =>
  page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string; payload: { accept?: string[]; rebuild?: boolean; dryRun?: boolean } }[] }).__kineFixtureCommands.filter((c) => c.type === 'editor.sync').map((c) => c.payload));

async function open(page: Page) {
  await page.goto('/?fixture=editor-offers&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  return { editor, timeline, banner: editor.getByRole('status', { name: 'Sync offers' }) };
}

test('two offers, Dismiss, Apply and the rebuild confirm', async ({ page }) => {
  const { editor, timeline, banner } = await open(page);
  const clips = timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ });
  await expect(banner).toBeVisible();
  const rows = banner.getByRole('button', { name: 'Apply' });
  await expect(rows).toHaveCount(2);
  await expect(banner.getByText(/was edited\. The canvas now selects S\d{3}_SH\d{2}_T02\.$/)).toBeVisible();
  await expect(banner.getByText(/was edited\. Its shot or take was removed on the canvas\.$/)).toBeVisible();
  const two = (await clips.nth(1).getAttribute('aria-label'))!.split(',')[0]!;
  expect(two).toMatch(/_T01$/); // the edit survives sync

  // Tab reaches Apply and Dismiss.
  await rows.first().focus();
  await page.keyboard.press('Tab');
  await expect(banner.getByRole('button', { name: 'Dismiss' }).first()).toBeFocused();

  await banner.getByRole('button', { name: 'Dismiss' }).nth(1).click();
  await expect(rows).toHaveCount(1);
  await expect(banner.getByText(/Its shot or take was removed/)).toHaveCount(0);

  await rows.first().click();
  await expect(banner).toHaveCount(0);
  await expect(clips.nth(1)).toHaveAttribute('aria-label', /_T02,/);
  const accepts = (await sent(page)).filter((p) => (p.accept ?? []).length > 0);
  expect(accepts).toHaveLength(1);
  expect(accepts[0]!.accept![0]).toMatch(/^swap-/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // Reload: the rebuild confirm lists what is lost.
  await page.goto('/?fixture=editor-offers&source=live');
  const trigger = editor.getByRole('button', { name: 'Rebuild from canvas' });
  await expect(trigger).toBeVisible({ timeout: 15_000 });
  await expect(clips.first()).toBeVisible();
  const before = await clips.count();
  await trigger.click();
  const dialog = page.getByRole('alertdialog', { name: 'Rebuild from canvas?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('The timeline is rebuilt from the selected takes. Your edits to these clips are lost:')).toBeVisible();
  await expect(dialog.getByText('Replaced').locator('..').getByRole('listitem')).toHaveText(['S001_SH02_T01']);
  await expect(dialog.getByText('Removed').locator('..').getByRole('listitem')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await sent(page)).filter((p) => p.rebuild === true && p.dryRun !== true)).toHaveLength(0);

  // Escape closes it and focus returns to the trigger.
  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await dialog.getByRole('button', { name: 'Rebuild' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(clips.nth(1)).toHaveAttribute('aria-label', /_T02,/);
  await expect(clips).toHaveCount(before - 1); // clip 3 is removed
  expect((await sent(page)).filter((p) => p.rebuild === true && p.dryRun !== true)).toHaveLength(1);
});
