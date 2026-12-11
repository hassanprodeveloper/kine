import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-134 E7-T04b (A-E7-9, A-E7-10): keyframe toggles in Properties, the keyframe lane on the selected clip, interpolation, key K; each action one undoable command.
test.use({ viewport: { width: 1440, height: 900 } });

const MOD = 'ControlOrMeta';
const K = 720 / 1080; // A-E6-2
const WIDTH = 1280;

async function open(page: Page) {
  await page.goto('/?fixture=editor-effects&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Home');
  return { editor, timeline, canvas: editor.getByRole('img', { name: 'Preview' }), props: editor.getByRole('region', { name: 'Properties' }), tc: editor.getByLabel('Timecode') };
}
/** The overlay clips share one span: select by keyboard. */
async function selectClip(timeline: Locator, page: Page, name: RegExp) {
  const clip = timeline.getByRole('button', { name });
  await clip.focus();
  await page.keyboard.press('Enter');
  await expect(clip).toHaveAttribute('aria-pressed', 'true');
  return clip;
}
/** Seek by frame steps from the start (24 fps). */
async function seekFrames(page: Page, tc: Locator, n: number) {
  await page.getByRole('group', { name: 'Timeline tracks' }).focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < n; i++) await page.getByRole('button', { name: 'Next frame' }).click();
  await expect(tc).toContainText(`00:00:${String(Math.floor(n / 24)).padStart(2, '0')}:${String(n % 24).padStart(2, '0')} /`);
}
/** The summed alpha-weighted difference of the text region between two canvas snapshots. */
const region = (canvas: Locator) =>
  canvas.evaluate((c: HTMLCanvasElement) => {
    const k = c.width / 1280;
    const d = c.getContext('2d')!.getImageData(Math.round(520 * k), Math.round(600 * k), Math.round(240 * k), Math.round(54 * k)).data;
    return Array.from(d);
  });
const differs = (a: number[], b: number[]) => a.some((v, i) => Math.abs(v - b[i]!) > 8);

test('the text clip shows its two opacity keys; opacity reads the animated value; a set writes a key; one undo', async ({ page }) => {
  const { timeline, canvas, props, tc } = await open(page);
  await selectClip(timeline, page, /^Title\b/);
  const keys = timeline.getByRole('button', { name: /^Keyframe \d\d:/ });
  await expect(keys).toHaveCount(2);
  await expect(timeline.getByRole('button', { name: 'Keyframe 00:00:00:00' })).toBeVisible();
  await expect(timeline.getByRole('button', { name: 'Keyframe 00:00:01:00' })).toBeVisible();
  await expect(props.getByRole('button', { name: 'Keyframe Opacity' })).toHaveAttribute('aria-pressed', 'true');

  // Transparent at 0 s, opaque at 1 s (text pixels appear and then hold).
  const at0 = await region(canvas);
  await seekFrames(page, tc, 24);
  await expect(props.getByRole('textbox', { name: 'Opacity' })).toHaveValue('100');
  await expect.poll(async () => differs(at0, await region(canvas))).toBe(true);

  // 0.5 s reads 50; setting 80 writes a third key; ⌘Z removes it in one step.
  await seekFrames(page, tc, 12);
  const opacity = props.getByRole('textbox', { name: 'Opacity' });
  await expect(opacity).toHaveValue('50');
  await opacity.fill('80');
  await page.keyboard.press('Enter');
  await expect(keys).toHaveCount(3);
  await expect(timeline.getByRole('button', { name: 'Keyframe 00:00:00:12' })).toBeVisible();
  await page.getByRole('button', { name: 'Next frame' }).focus();
  await page.keyboard.press(`${MOD}+z`);
  await expect(keys).toHaveCount(2);
  await expect(opacity).toHaveValue('50');
});

test('keyboard only: arrows move a focused key a frame, Delete removes it; K toggles the animated keys; Home and End seek', async ({ page }) => {
  const { timeline, props, tc } = await open(page);
  await selectClip(timeline, page, /^Title\b/);
  const one = timeline.getByRole('button', { name: 'Keyframe 00:00:01:00' });
  await one.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const moved = timeline.getByRole('button', { name: 'Keyframe 00:00:01:02' });
  await expect(moved).toBeVisible();
  await expect(moved).toBeFocused();
  await page.keyboard.press('End');
  await expect(tc).toContainText('00:00:01:02 /');
  await page.keyboard.press('Home');
  await expect(tc).toContainText('00:00:00:00 /');
  await page.keyboard.press('Delete');
  await expect(moved).toHaveCount(0);
  await expect(timeline.getByRole('button', { name: /^Keyframe \d\d:/ })).toHaveCount(1);

  // K at a frame without a key adds one for the animated path (Opacity) and again removes it.
  await seekFrames(page, tc, 6);
  await timeline.getByRole('button', { name: /^Title\b/ }).focus();
  await page.keyboard.press('k');
  await expect(timeline.getByRole('button', { name: 'Keyframe 00:00:00:06' })).toBeVisible();
  await expect(props.getByRole('button', { name: 'Keyframe Opacity' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('k');
  await expect(timeline.getByRole('button', { name: 'Keyframe 00:00:00:06' })).toHaveCount(0);
});

test('context menu Hold on the first key holds the value at 0 s', async ({ page }) => {
  const { timeline, props, tc } = await open(page);
  await selectClip(timeline, page, /^Title\b/);
  await timeline.getByRole('button', { name: 'Keyframe 00:00:00:00' }).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Keyframe menu' });
  await expect(menu.getByRole('menuitem')).toHaveText(['Linear', 'Hold', 'Bezier', 'Delete keyframe']);
  await menu.getByRole('menuitem', { name: 'Hold' }).click();
  await seekFrames(page, tc, 12);
  await expect(props.getByRole('textbox', { name: 'Opacity' })).toHaveValue('0');
});

test('Position X on the rectangle: two keys; the transform box follows the animated position', async ({ page }) => {
  const { timeline, canvas, props, tc } = await open(page);
  await selectClip(timeline, page, /^Rectangle\b/);
  const toggle = props.getByRole('button', { name: 'Keyframe Position X' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await seekFrames(page, tc, 24);
  const x = props.getByRole('textbox', { name: 'Position X' });
  await x.fill('300');
  await page.keyboard.press('Enter');
  await expect(timeline.getByRole('button', { name: /^Keyframe \d\d:/ })).toHaveCount(2);
  await seekFrames(page, tc, 12);
  await expect(x).toHaveValue('-150');
  const box = (await canvas.boundingBox())!;
  const move = (await page.getByTestId('transform-handles').locator('[data-handle="move"]').boundingBox())!;
  const css = box.width / WIDTH;
  expect(Math.abs(move.x + move.width / 2 - (box.x + (640 + -150 * K) * css))).toBeLessThan(2);
});
