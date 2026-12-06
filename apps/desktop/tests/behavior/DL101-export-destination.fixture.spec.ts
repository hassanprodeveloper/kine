import { expect, test } from '@playwright/test';
import { openSelect, pickOption } from './helpers/kit';

// DL-101 (1), (3): the Export dialog shows a remembered Destination with Change…, sends the destination with the job,
// disables an unavailable format, shows progress, then Reveal; a delivery failure offers Retry.
type Sent = { type: string; payload: unknown }[];
const sent = (page: import('@playwright/test').Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
const push = (page: import('@playwright/test').Page, data: unknown): Promise<void> => page.evaluate((d) => (window as unknown as { __kineExportEvents: (x: unknown) => void }).__kineExportEvents(d), data);

test('DL101 Change… keeps the old path on cancel, export sends it, progress then Reveal', async ({ page }) => {
  await page.goto('/?fixture=export-dialog');
  await page.getByRole('button', { name: 'Export clips' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Export clips' });
  const dest = dialog.getByTestId('export-destination');
  await expect(dest).toHaveText('/Users/me/Exports');
  expect((await sent(page)).length).toBe(0); // nothing runs on open
  const formats = await openSelect(page, 'Format');
  await expect(formats.getByRole('option', { name: /ProRes 422 HQ/ })).toHaveAttribute('aria-disabled', 'true');
  await expect(formats.getByRole('option', { name: /ProRes 422 HQ/ })).toHaveText(/Not available on this computer/);
  await page.keyboard.press('Escape');
  await expect(formats).toBeHidden();
  await dialog.getByRole('button', { name: 'Change…' }).click();
  await expect(dest).toHaveText('/Volumes/Out/Films');
  await dialog.getByRole('button', { name: 'Change…' }).click(); // the picker is cancelled
  await expect(dest).toHaveText('/Volumes/Out/Films');
  await pickOption(await openSelect(page, 'Format'), /^MOV ProRes 422$/);
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(dialog.getByRole('progressbar', { name: 'Export progress' })).toBeVisible();
  expect((await sent(page)).find((c) => c.type === 'export.takes')?.payload).toEqual({ scope: { kind: 'project' }, format: 'mov_prores_422', destination: '/Volumes/Out/Films' });
  await push(page, { exportId: 'job1', state: 'running', progress: 40, out_rel_path: null, error: null });
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect((await sent(page)).map((c) => c.type)).toContain('export.cancel');
  await push(page, { exportId: 'job1', state: 'done', progress: 100, out_rel_path: '/Volumes/Out/Films/x', error: null });
  await dialog.getByRole('button', { name: 'Reveal' }).click();
  expect((await sent(page)).find((c) => c.type === 'export.reveal')?.payload).toEqual({ exportId: 'job1' });
});

test('DL101 timeline mode sends export.timeline; a delivery failure offers Retry', async ({ page }) => {
  await page.goto('/?fixture=export-dialog');
  await page.getByRole('button', { name: 'Export timeline' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Export timeline' });
  await dialog.getByRole('radio', { name: 'Scenes' }).check({ force: true });
  await dialog.getByRole('checkbox', { name: /S02/ }).check({ force: true });
  await pickOption(await openSelect(page, 'Format'), 'FCPXML');
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  expect((await sent(page)).find((c) => c.type === 'export.timeline')?.payload).toEqual({ scope: { kind: 'scenes', sceneIds: ['s2'] }, format: 'fcpxml', destination: '/Users/me/Exports' });
  const error = { code: 'export_destination_unwritable', message: "Can't write to the export folder", retryable: true, at: 1 };
  await push(page, { exportId: 'job1', state: 'failed', progress: 100, out_rel_path: null, error });
  await dialog.getByRole('button', { name: 'Retry' }).click();
  expect((await sent(page)).find((c) => c.type === 'export.retryDelivery')?.payload).toEqual({ exportId: 'job1', destination: '/Users/me/Exports' });
});

test('DL101 a failed delivery shows Change… and Retry in the dialog', async ({ page }) => {
  await page.goto('/?fixture=export-dialog');
  await page.getByRole('button', { name: 'Export clips' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Export clips' });
  await pickOption(await openSelect(page, 'Format'), /^MOV ProRes 422$/);
  await dialog.getByRole('button', { name: 'Export', exact: true }).click();
  const error = { code: 'export_destination_missing', message: 'Export folder not found', retryable: true, at: 1 };
  await push(page, { exportId: 'job1', state: 'failed', progress: 100, out_rel_path: null, error });
  await expect(dialog.getByRole('button', { name: 'Change…' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Retry' })).toBeVisible();
});
