import { expect, test, type Page } from '@playwright/test';

// DL-134 (7), E4-T04: the editor toolbar "Export" opens the export dialog in editor scope; Export sends `export.editor`.
test.use({ viewport: { width: 1440, height: 900 } });

async function open(page: Page, fixture: string) {
  await page.goto(`/?fixture=${fixture}&source=live`);
  const region = page.getByRole('region', { name: 'Video editor' });
  await expect(region.getByRole('region', { name: 'Timeline' }).getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  return region;
}

async function startExport(page: Page, fixture: string) {
  const region = await open(page, fixture);
  await region.getByRole('toolbar', { name: 'Editor' }).getByRole('button', { name: 'Export' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Change…' }).click();
  await expect(dialog.getByTestId('export-destination')).toHaveText('/Users/me/Exports');
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  return dialog;
}

test('the toolbar Export opens "Export film" with a Format select and no Scope', async ({ page }) => {
  const region = await open(page, 'editor-export');
  await region.getByRole('toolbar', { name: 'Editor' }).getByRole('button', { name: 'Export' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Export the edited timeline as one video file.')).toBeVisible();
  await expect(dialog.getByRole('radiogroup', { name: 'Scope' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: /Format/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeDisabled();
});

test('Export shows progress, then done with Reveal', async ({ page }) => {
  const dialog = await startExport(page, 'editor-export');
  await expect(dialog.getByRole('progressbar', { name: 'Export progress' })).toBeVisible();
  await expect(dialog.getByRole('progressbar', { name: 'Export done' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Reveal' })).toBeVisible();
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string; payload: unknown }[] }).__kineFixtureCommands.filter((c) => c.type === 'export.editor'));
  expect(sent).toEqual([{ type: 'export.editor', payload: { format: 'mp4_h264', destination: '/Users/me/Exports' }, stream: expect.any(String) }]);
});

test('on the render path the renderer opens and finishes the render', async ({ page }) => {
  const dialog = await startExport(page, 'editor-export-render');
  await expect(dialog.getByRole('progressbar', { name: 'Export done' })).toBeVisible({ timeout: 15_000 });
  const calls = await page.evaluate(() => (window as unknown as { __kineFixtureRenderCalls: string[] }).__kineFixtureRenderCalls);
  expect(calls[0]).toBe('open');
  expect(calls[calls.length - 1]).toBe('finish');
});

test('Cancel while running shows "Export cancelled."', async ({ page }) => {
  const dialog = await startExport(page, 'editor-export-hold');
  await expect(dialog.getByRole('progressbar', { name: 'Export progress' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog.getByText('Export cancelled.')).toBeVisible();
});

test('a delivery failure offers Retry', async ({ page }) => {
  const dialog = await startExport(page, 'editor-export-fail');
  await expect(dialog.getByRole('button', { name: 'Retry' })).toBeVisible();
});

test('an empty timeline disables Export', async ({ page }) => {
  await page.goto('/?fixture=editor-empty&source=live');
  const bar = page.getByRole('region', { name: 'Video editor' }).getByRole('toolbar', { name: 'Editor' });
  await expect(bar.getByRole('button', { name: 'Export' })).toBeDisabled();
  const button = bar.getByRole('button', { name: 'Export' });
  await button.focus();
  await expect(page.getByRole('tooltip', { name: 'Nothing to export yet' })).toBeVisible();
  await button.click({ force: true });
  await expect(page.getByRole('dialog', { name: 'Export film' })).toHaveCount(0);
});

test('hiding the only populated track disables Export; showing it enables it again (A-E4-1)', async ({ page }) => {
  const region = await open(page, 'editor-film');
  const timeline = region.getByRole('region', { name: 'Timeline' });
  const exportButton = region.getByRole('toolbar', { name: 'Editor' }).getByRole('button', { name: 'Export' });
  await expect(exportButton).toBeEnabled();
  await timeline.getByRole('button', { name: 'Hide Main' }).click();
  await expect(exportButton).toBeDisabled();
  await exportButton.focus();
  await expect(page.getByRole('tooltip', { name: 'Nothing to export yet' })).toBeVisible();
  await timeline.getByRole('button', { name: 'Hide Main' }).click();
  await expect(exportButton).toBeEnabled();
});
