import { expect, test, type Page } from '@playwright/test';

// DL-134 E5-T02c (A-E5-3, A-E5-4, A-E5-11): audio clips on audio tracks, Volume and Mute in Properties, Extract and Recover audio.
test.use({ viewport: { width: 1440, height: 900 } });

const MOD = 'ControlOrMeta';
type Save = { type: string; payload: { project: { tracks: { audio: { name: string; elements: { name: string; volume?: number; muted: boolean }[] }[] } } } };
const saves = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Save[] }).__kineFixtureCommands.filter((c) => c.type === 'editor.save'));

test('audio clip: volume and mute; extract and recover audio; undo; persistence', async ({ page }) => {
  await page.goto('/?fixture=editor-audio&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  const props = editor.getByRole('region', { name: 'Properties' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });

  // The track row "Audio 1" shows the clip "Tone"; selecting it shows Volume and Mute.
  await expect(timeline.getByText('Audio 1', { exact: true })).toBeVisible();
  const tone = timeline.getByRole('button', { name: /^Tone\b/ });
  await expect(tone).toBeVisible();
  await tone.click();
  await expect(props.getByRole('textbox', { name: 'Volume' })).toBeVisible();
  await expect(props.getByRole('switch', { name: 'Mute' })).toBeVisible();

  // Volume -6 + Enter: one save with volume -6 on "Tone".
  const before = (await saves(page)).length;
  const volume = props.getByRole('textbox', { name: 'Volume' });
  await volume.fill('-6');
  await volume.press('Enter');
  await expect.poll(async () => (await saves(page)).length).toBe(before + 1);
  const last = (await saves(page)).at(-1)!;
  expect(last.payload.project.tracks.audio[0]!.elements.find((e) => e.name === 'Tone')!.volume).toBe(-6);

  // Mute on: the clip's name ends ", muted".
  await props.getByRole('switch', { name: 'Mute' }).click({ force: true });
  await expect(timeline.getByRole('button', { name: /^Tone.*, muted$/ })).toBeVisible();

  // Extract audio on the first main clip: Audio 1 is busy over 0–2 s, so the copy goes on "Audio 2".
  const first = timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first();
  const name = (await first.getAttribute('aria-label'))!.split(',')[0]!;
  await first.click({ button: 'right' });
  await page.getByRole('menu', { name: 'Clip menu' }).getByRole('menuitem', { name: 'Extract audio' }).click();
  await expect(timeline.getByText('Audio 2', { exact: true })).toBeVisible();
  await expect(timeline.getByRole('button', { name: new RegExp(`^${name}.*, audio extracted$`) })).toBeVisible();
  const copy = timeline.getByRole('button', { name: new RegExp(`^${name}(?!.*audio extracted)`) });
  await expect(copy).toHaveCount(1);
  const toneBox = (await timeline.getByRole('button', { name: /^Tone\b/ }).boundingBox())!;
  expect((await copy.boundingBox())!.y).toBeGreaterThan(toneBox.y); // "Audio 2" is below "Audio 1"
  await expect(props.getByRole('button', { name: 'Recover audio' })).toBeVisible();

  // Undo three times returns to the seed; redo the extract, leave and come back.
  for (let i = 0; i < 3; i++) await page.keyboard.press(`${MOD}+z`);
  await expect(timeline.getByText('Audio 2', { exact: true })).toHaveCount(0);
  await expect(timeline.getByRole('button', { name: /^Tone\b/ })).toBeVisible();
  await expect(timeline.getByRole('button', { name: /audio extracted/ })).toHaveCount(0);
  await page.keyboard.press(`${MOD}+Shift+z`);
  await page.keyboard.press(`${MOD}+Shift+z`);
  await page.keyboard.press(`${MOD}+Shift+z`);
  await expect(timeline.getByText('Audio 2', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Canvas' }).click();
  await page.getByRole('radio', { name: 'Editor' }).click();
  await expect(timeline.getByText('Audio 2', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(timeline.getByRole('button', { name: new RegExp(`^${name}.*, audio extracted$`) })).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
