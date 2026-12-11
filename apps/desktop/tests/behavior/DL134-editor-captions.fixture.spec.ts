import { expect, test, type Locator, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// DL-134 (8) E8-T02b: generate captions from the transcript, import a .srt, edit the text, restyle the track; the preview draws them.
test.use({ viewport: { width: 1440, height: 900 } });

const MOD = 'ControlOrMeta';
const SRT = fileURLToPath(new URL('./fixtures/captions.srt', import.meta.url));
type Save = { type: string; payload: { project: { tracks: { overlay: { name: string; elements: { id: string; type: string; content?: string; style?: { color: string } }[] }[] } } } };
const saves = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Save[] }).__kineFixtureCommands.filter((c) => c.type === 'editor.save'));
const lastSave = async (page: Page) => (await saves(page)).at(-1)!.payload.project;
const step = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureTranscribeStep: () => void }).__kineFixtureTranscribeStep());

async function open(page: Page, fixture: string) {
  await page.goto(`/?fixture=${fixture}&source=live`);
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  await editor.getByRole('tab', { name: 'Captions' }).click();
  return { editor, timeline, canvas: editor.getByRole('img', { name: 'Preview' }) };
}
/** The fixture clips draw an opaque placeholder frame everywhere, so "drawn" means white caption pixels (the default style) in the bottom 10 % band, centred. */
const bottomBand = (canvas: Locator) =>
  canvas.evaluate((c: HTMLCanvasElement) => {
    const y0 = Math.round(c.height * 0.9);
    const d = c.getContext('2d')!.getImageData(Math.round(c.width / 2) - 150, y0, 300, c.height - y0).data;
    let white = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! > 250 && d[i + 1]! > 250 && d[i + 2]! > 250) white++;
    return white > 50;
  });
const noScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('Transcribe, Add captions: a Captions track with caption clips; one undo removes them all', async ({ page }) => {
  const { editor, timeline } = await open(page, 'editor-captions');
  await expect(editor.getByRole('button', { name: 'Add captions' })).toBeDisabled();
  await editor.getByRole('button', { name: 'Transcribe' }).click();
  await step(page);
  await step(page);
  await expect(editor.getByRole('grid', { name: 'Transcript' }).getByRole('row').first()).toBeVisible();
  await editor.getByRole('button', { name: 'Add captions' }).click();
  await expect(timeline.getByRole('button', { name: 'Hide Captions' })).toBeVisible();
  await expect(timeline.getByRole('button', { name: /^Caption 1\b|^Hello there/ }).first()).toBeVisible();
  await expect.poll(async () => (await lastSave(page)).tracks.overlay.find((t) => t.name === 'Captions')?.elements.every((e) => e.id.startsWith('caption-') && e.type === 'text')).toBe(true);
  expect((await lastSave(page)).tracks.overlay.find((t) => t.name === 'Captions')!.elements.length).toBeGreaterThan(0);
  await page.keyboard.press(`${MOD}+z`);
  await expect(timeline.getByRole('button', { name: 'Hide Captions' })).toHaveCount(0);
  await expect.poll(async () => (await lastSave(page)).tracks.overlay.length).toBe(0);
  expect(await noScroll(page)).toBe(true);
});

test('Import subtitles reads an .srt in the renderer: two captions, one malformed cue skipped', async ({ page }) => {
  const { editor, timeline } = await open(page, 'editor-film');
  const chooser = page.waitForEvent('filechooser');
  await editor.getByRole('button', { name: 'Import subtitles' }).click();
  await (await chooser).setFiles(SRT);
  await expect(editor.getByRole('status').filter({ hasText: 'Imported 2 subtitle cue(s) and skipped 1 malformed cue(s).' })).toBeVisible();
  await expect(timeline.getByRole('button', { name: 'Hide Captions' })).toBeVisible();
  await expect(editor.getByRole('grid', { name: 'Captions' }).getByRole('row')).toHaveCount(2);
  expect(await noScroll(page)).toBe(true);
});

test('edit a caption, restyle the track, and the preview draws the captions', async ({ page }) => {
  const { editor, timeline, canvas } = await open(page, 'editor-captioned');
  const grid = editor.getByRole('grid', { name: 'Captions' });
  await expect(grid.getByRole('row')).toHaveCount(2);

  const text = editor.getByRole('textbox', { name: 'Caption 1 text' });
  await text.fill('Hi there,');
  await page.keyboard.press('Enter');
  await expect(timeline.getByRole('button', { name: /^Hi there/ })).toBeVisible();
  await expect.poll(async () => (await lastSave(page)).tracks.overlay[0]!.elements[0]!.content).toBe('Hi there,');

  const colour = editor.getByRole('group', { name: 'Caption style' }).getByRole('textbox', { name: 'Colour', exact: true });
  await colour.fill('#ffff00');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await lastSave(page)).tracks.overlay[0]!.elements.map((e) => e.style?.color)).toEqual(['#ffff00', '#ffff00']);
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press(`${MOD}+z`);
  await expect.poll(async () => (await lastSave(page)).tracks.overlay[0]!.elements.map((e) => e.style?.color)).toEqual(['#ffffff', '#ffffff']);

  await page.keyboard.press('Home');
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  await expect(editor.getByLabel('Timecode')).toContainText('00:00:00:12');
  await expect.poll(() => bottomBand(canvas)).toBe(true);
  expect(await noScroll(page)).toBe(true);
});

test('the film without captions draws nothing in the bottom band', async ({ page }) => {
  const { editor, canvas } = await open(page, 'editor-film');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Home');
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  await expect(editor.getByLabel('Timecode')).toContainText('00:00:00:12');
  expect(await bottomBand(canvas)).toBe(false);
});

test('a caption text field keeps ArrowLeft, ArrowRight, Home and End; rows still navigate with the arrows', async ({ page }) => {
  const { editor } = await open(page, 'editor-captioned');
  const text = editor.getByRole('textbox', { name: 'Caption 1 text' });
  await text.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('x');
  await expect(text).toHaveValue('Hello therxe,');
  await expect(text).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('y');
  await expect(text).toHaveValue('Hello therxey,');
  await expect(text).toBeFocused();
});

test('with focus on a caption row, ArrowDown moves to the next row', async ({ page }) => {
  const { editor } = await open(page, 'editor-captioned');
  const rows = editor.getByRole('grid', { name: 'Captions' }).getByRole('row');
  await rows.first().focus();
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
});
