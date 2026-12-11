import { expect, test, type Page } from '@playwright/test';

// DL-134 (8) E8-T01d: the Captions tab. A model downloads only after the size dialog is confirmed; the transcript lists the segments.
test.use({ viewport: { width: 1440, height: 900 } });

type Call = { type: string; payload: unknown };
const calls = (page: Page, type: string) => page.evaluate((t) => (window as unknown as { __kineFixtureCommands: Call[] }).__kineFixtureCommands.filter((c) => c.type === t), type);
const step = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureTranscribeStep: () => void }).__kineFixtureTranscribeStep());

async function open(page: Page, fixture: string) {
  await page.goto(`/?fixture=${fixture}&source=live`);
  const editor = page.getByRole('region', { name: 'Video editor' });
  await expect(editor.getByRole('region', { name: 'Timeline' }).getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  await editor.getByRole('tab', { name: 'Captions' }).click();
  return editor;
}

test('a model is downloaded only after the size dialog is confirmed', async ({ page }) => {
  const editor = await open(page, 'editor-film');
  const model = editor.getByRole('group', { name: 'Model' });
  await expect(model.getByRole('button', { name: /Small · / })).toContainText('Small · ');
  await expect(model.getByText('Not downloaded')).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Transcribe' })).toBeDisabled();
  expect(await calls(page, 'transcribe.downloadModel')).toHaveLength(0);

  await editor.getByRole('button', { name: 'Download model' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Download Small model?' });
  await expect(dialog).toContainText('will be downloaded from Hugging Face (huggingface.co)');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await editor.getByRole('button', { name: 'Download model' }).click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await calls(page, 'transcribe.downloadModel')).toHaveLength(0);

  await editor.getByRole('button', { name: 'Download model' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Download' }).click();
  const sent = await calls(page, 'transcribe.downloadModel');
  expect(sent).toHaveLength(1);
  expect(sent[0]!.payload).toEqual({ modelId: 'whisper-small' });
  await step(page);
  await step(page);
  await expect(editor.getByRole('progressbar', { name: 'Model download' })).toBeVisible();
  await expect(model.getByText('Downloading 50%')).toBeVisible();
  await step(page);
  await step(page);
  await expect(model.getByText('Ready')).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Transcribe' })).toBeEnabled();
  expect((await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))).toBe(true);
});

test('Transcribe lists the segments; Remove model returns to Not downloaded', async ({ page }) => {
  const editor = await open(page, 'editor-captions');
  await editor.getByRole('button', { name: 'Transcribe' }).click();
  const run = await calls(page, 'transcribe.run');
  expect(run).toHaveLength(1);
  expect(run[0]!.payload).toMatchObject({ modelId: 'whisper-small', language: 'auto' });
  expect((run[0]!.payload as { assetIds: string[] }).assetIds.length).toBeGreaterThan(0);
  await expect(editor.getByRole('progressbar', { name: 'Transcribing' })).toBeVisible();
  await step(page);
  await step(page);
  const grid = editor.getByRole('grid', { name: 'Transcript' });
  await expect(grid.getByRole('row')).toHaveCount(2);
  await expect(grid).toContainText('Hello there, welcome to the film.');
  await expect(grid).toContainText('This is Kine.');
  await grid.getByRole('row').nth(1).scrollIntoViewIfNeeded();
  await expect(grid.getByRole('row').nth(1)).toBeInViewport();
  await editor.getByRole('button', { name: 'Remove model' }).click();
  await expect(editor.getByRole('group', { name: 'Model' }).getByText('Not downloaded')).toBeVisible();
});
