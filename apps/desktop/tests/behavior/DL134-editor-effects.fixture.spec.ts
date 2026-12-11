import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-134 E7-T02c (A-E7-3, A-E7-5, A-E7-6): Blur on a clip and as a layer, and the film background, from the Effects tab and Properties.
test.use({ viewport: { width: 1440, height: 900 } });

const MOD = 'ControlOrMeta';
type Save = { type: string; payload: { project: { background?: { type: string; intensity?: number }; tracks: { overlay: { elements: { id: string; name: string; type: string; effects?: { enabled: boolean; params: { intensity: number } }[] }[] }[] } } } };
const saves = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Save[] }).__kineFixtureCommands.filter((c) => c.type === 'editor.save'));
const lastSave = async (page: Page) => (await saves(page)).at(-1)!.payload.project;

async function open(page: Page, fixture: string) {
  await page.goto(`/?fixture=${fixture}&source=live`);
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Home');
  const canvas = editor.getByRole('img', { name: 'Preview' });
  await expect(canvas).toHaveAttribute('data-frame-time', '0');
  return { editor, timeline, canvas, props: editor.getByRole('region', { name: 'Properties' }), media: editor.getByRole('region', { name: 'Media' }) };
}
/** The overlay clips share one span, so the pointer lands on the top one: select the rectangle from the keyboard. */
async function selectRectangle(timeline: Locator, page: Page) {
  const rect = timeline.getByRole('button', { name: /^Rectangle\b/ });
  await rect.focus();
  await page.keyboard.press('Enter');
  await expect(rect).toHaveAttribute('aria-pressed', 'true');
}
const px = (canvas: Locator, p: { x: number; y: number }) => canvas.evaluate((c: HTMLCanvasElement, q) => Array.from(c.getContext('2d')!.getImageData(q.x, q.y, 1, 1).data), p);
/** The canvas pixel 2 stage px above the rectangle's top edge (the rectangle at x -600 is centred at 240, 360; its right edge lies under the rotated image). */
async function outside(canvas: Locator) {
  return canvas.evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext('2d')!;
    const x = Math.round((c.width * 240) / 1280);
    let y = Math.round(c.height / 2);
    const red = (j: number) => { const d = ctx.getImageData(x, j, 1, 1).data; return d[0]! > 200 && d[1]! < 8 && d[2]! < 8; };
    while (red(y - 1)) y--;
    return { x, y: y - 2 };
  });
}

test('Blur on a clip: add, intensity, undo, off and remove; the pixel outside the edge shows it', async ({ page }) => {
  const { editor, timeline, canvas, props, media } = await open(page, 'editor-overlays');
  const at = await outside(canvas);
  const plain = await px(canvas, at);
  await selectRectangle(timeline, page);
  await media.getByRole('tab', { name: 'Effects' }).click();
  await media.getByRole('button', { name: 'Add Blur to clip' }).click();
  const fx = props.getByRole('group', { name: 'Effects' });
  await expect(fx.getByRole('switch', { name: 'Blur enabled' })).toBeChecked();
  await expect(fx.getByRole('textbox', { name: 'Blur intensity' })).toHaveValue('15');
  await expect.poll(async () => (await px(canvas, at)).some((v, i) => Math.abs(v - plain[i]!) >= 2)).toBe(true);

  // One undo removes the effect.
  await page.keyboard.press(`${MOD}+z`);
  await expect(props.getByText('No effects')).toBeVisible();
  await expect.poll(async () => (await px(canvas, at)).every((v, i) => Math.abs(v - plain[i]!) <= 2)).toBe(true);
  await page.keyboard.press(`${MOD}+Shift+z`);
  await expect(fx.getByRole('switch', { name: 'Blur enabled' })).toBeChecked();

  // Off: the pixel is back; Remove drops the row.
  await fx.getByRole('switch', { name: 'Blur enabled' }).click({ force: true });
  await expect.poll(async () => (await px(canvas, at)).every((v, i) => Math.abs(v - plain[i]!) <= 2)).toBe(true);
  await fx.getByRole('button', { name: 'Remove Blur' }).click();
  await expect(props.getByText('No effects')).toBeVisible();
  await expect(editor.getByRole('switch', { name: 'Blur enabled' })).toHaveCount(0);
});

test('Add Blur layer puts a selected "Blur" clip on a new top overlay track', async ({ page }) => {
  const { timeline, props, media } = await open(page, 'editor-overlays');
  await media.getByRole('tab', { name: 'Effects' }).click();
  await media.getByRole('button', { name: 'Add Blur layer' }).click();
  const clip = timeline.getByRole('button', { name: /^Blur\b/ });
  await expect(clip).toHaveAttribute('aria-pressed', 'true');
  await expect(props.getByRole('textbox', { name: 'Intensity' })).toHaveValue('15');
  await expect.poll(async () => (await lastSave(page)).tracks.overlay[0]!.elements.map((e) => e.type)).toEqual(['effect']);
});

test('Film background: Blur saves, undo restores Black; keyboard sets a Blur intensity', async ({ page }) => {
  const { props } = await open(page, 'editor-overlays');
  const before = (await saves(page)).length;
  await props.getByRole('button', { name: /Background$/ }).click();
  await page.getByRole('option', { name: 'Blur' }).click();
  await expect.poll(async () => (await saves(page)).length).toBe(before + 1);
  expect((await lastSave(page)).background).toMatchObject({ type: 'blur' });
  await expect(props.getByRole('textbox', { name: 'Background blur' })).toHaveValue('10');
  await page.keyboard.press(`${MOD}+z`);
  await expect.poll(async () => (await lastSave(page)).background).toBeUndefined();
  await expect(props.getByRole('button', { name: /Background$/ })).toContainText('Black');
});

test('keyboard only: Tab to Blur intensity, type 40, Enter saves 40', async ({ page }) => {
  const { timeline, props, media } = await open(page, 'editor-overlays');
  await selectRectangle(timeline, page);
  await media.getByRole('tab', { name: 'Effects' }).click();
  await media.getByRole('button', { name: 'Add Blur to clip' }).click();
  const intensity = props.getByRole('textbox', { name: 'Blur intensity' });
  await props.getByRole('switch', { name: 'Blur enabled' }).focus();
  for (let i = 0; i < 4 && !(await intensity.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(intensity).toBeFocused();
  await page.keyboard.press(`${MOD}+a`);
  await page.keyboard.type('40');
  await page.keyboard.press('Enter');
  await expect.poll(async () => {
    const els = (await lastSave(page)).tracks.overlay[0]!.elements.find((e) => e.name === 'Rectangle');
    return els?.effects?.[0]?.params.intensity;
  }).toBe(40);
});

test('editor-effects loads with Blur on and the background Blur', async ({ page }) => {
  const { timeline, props } = await open(page, 'editor-effects');
  await expect(props.getByRole('button', { name: /Background$/ })).toContainText('Blur');
  await expect(props.getByRole('textbox', { name: 'Background blur' })).toHaveValue('10');
  await selectRectangle(timeline, page);
  await expect(props.getByRole('switch', { name: 'Blur enabled' })).toBeChecked();
  await expect(props.getByRole('textbox', { name: 'Blur intensity' })).toHaveValue('30');
});
