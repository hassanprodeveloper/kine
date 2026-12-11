import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-134 E7-T03b (A-E7-8): masks in Properties: add, type, invert, keyboard fields, remove, and the seeded ellipse of editor-effects.
test.use({ viewport: { width: 1440, height: 900 } });

const MOD = 'ControlOrMeta';
type Mask = { id: string; type: string; params: Record<string, number | boolean | string> };
type Save = { type: string; payload: { project: { tracks: { overlay: { elements: { id: string; name: string; masks?: Mask[] }[] }[] } } } };
const saves = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Save[] }).__kineFixtureCommands.filter((c) => c.type === 'editor.save'));
const savedMasks = async (page: Page, name: string) => (await saves(page)).at(-1)?.payload.project.tracks.overlay[0]!.elements.find((e) => e.name === name)?.masks;

async function open(page: Page, fixture: string) {
  await page.goto(`/?fixture=${fixture}&source=live`);
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Home');
  const canvas = editor.getByRole('img', { name: 'Preview' });
  await expect(canvas).toHaveAttribute('data-frame-time', '0');
  return { timeline, canvas, props: editor.getByRole('region', { name: 'Properties' }) };
}
async function select(timeline: Locator, page: Page, name: RegExp) {
  const clip = timeline.getByRole('button', { name });
  await clip.focus();
  await page.keyboard.press('Enter');
  await expect(clip).toHaveAttribute('aria-pressed', 'true');
}
const px = (canvas: Locator, p: { x: number; y: number }) => canvas.evaluate((c: HTMLCanvasElement, q) => Array.from(c.getContext('2d')!.getImageData(q.x, q.y, 1, 1).data), p);
const isRed = (d: number[]) => d[0]! > 200 && d[1]! < 8 && d[2]! < 8;
/** The rectangle's top-left corner pixel (2 px inside) and centre, found on the unmasked canvas. */
async function rectPoints(canvas: Locator) {
  return canvas.evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext('2d')!;
    const cx = Math.round((c.width * 240) / 1280);
    const cy = Math.round(c.height / 2);
    const red = (x: number, y: number) => { const d = ctx.getImageData(x, y, 1, 1).data; return d[0]! > 200 && d[1]! < 8 && d[2]! < 8; };
    let top = cy;
    let left = cx;
    while (red(cx, top - 1)) top--;
    while (red(left - 1, cy)) left--;
    return { corner: { x: left + 2, y: top + 2 }, centre: { x: cx, y: cy } };
  });
}

test('Ellipse on the rectangle clears its corner, Invert swaps, one undo removes the mask', async ({ page }) => {
  const { timeline, canvas, props } = await open(page, 'editor-overlays');
  const { corner, centre } = await rectPoints(canvas);
  expect(isRed(await px(canvas, corner))).toBe(true);
  await select(timeline, page, /^Rectangle\b/);
  const group = props.getByRole('group', { name: 'Mask' });
  await expect(group.getByRole('button', { name: /Mask type/ })).toContainText('None');
  await group.getByRole('button', { name: /Mask type/ }).click();
  await page.getByRole('option', { name: 'Ellipse' }).click();
  await expect.poll(async () => isRed(await px(canvas, corner))).toBe(false);
  expect(isRed(await px(canvas, centre))).toBe(true);
  await expect.poll(async () => (await savedMasks(page, 'Rectangle'))?.[0]?.type).toBe('ellipse');

  await group.getByRole('switch', { name: 'Invert mask' }).click({ force: true });
  await expect.poll(async () => isRed(await px(canvas, centre))).toBe(false);
  expect(isRed(await px(canvas, corner))).toBe(true);
  // Undo runs from the timeline: a focused switch keeps its own keys.
  await timeline.getByRole('button', { name: /^Rectangle\b/ }).focus();
  await page.keyboard.press(`${MOD}+z`);
  await expect.poll(async () => isRed(await px(canvas, centre))).toBe(true);
  await page.keyboard.press(`${MOD}+z`);
  await expect(group.getByRole('button', { name: /Mask type/ })).toContainText('None');
  await expect.poll(async () => isRed(await px(canvas, corner))).toBe(true);
});

test('keyboard only: Tab to Width, type 100, Enter saves it; Feather 20 saves', async ({ page }) => {
  const { timeline, props } = await open(page, 'editor-overlays');
  await select(timeline, page, /^Rectangle\b/);
  const group = props.getByRole('group', { name: 'Mask' });
  await group.getByRole('button', { name: /Mask type/ }).click();
  await page.getByRole('option', { name: 'Rectangle' }).click();
  const width = group.getByRole('textbox', { name: 'Width', exact: true });
  await group.getByRole('textbox', { name: 'Centre Y' }).focus();
  await page.keyboard.press('Tab');
  await expect(width).toBeFocused();
  await page.keyboard.press(`${MOD}+a`);
  await page.keyboard.type('100');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await savedMasks(page, 'Rectangle'))?.[0]?.params['width']).toBe(100);
  const feather = group.getByRole('textbox', { name: 'Feather' });
  await feather.focus();
  await page.keyboard.press(`${MOD}+a`);
  await page.keyboard.type('20');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await savedMasks(page, 'Rectangle'))?.[0]?.params['feather']).toBe(20);
});

test('Remove mask shows Mask type None', async ({ page }) => {
  const { timeline, props } = await open(page, 'editor-overlays');
  await select(timeline, page, /^Rectangle\b/);
  const group = props.getByRole('group', { name: 'Mask' });
  await group.getByRole('button', { name: /Mask type/ }).click();
  await page.getByRole('option', { name: 'Star' }).click();
  await group.getByRole('button', { name: 'Remove mask' }).click();
  await expect(group.getByRole('button', { name: /Mask type/ })).toContainText('None');
  await expect(group.getByRole('textbox', { name: 'Feather' })).toHaveCount(0);
  await expect.poll(async () => (await savedMasks(page, 'Rectangle'))).toBeUndefined();
});

test('editor-effects loads with the ellipse mask listed on the image', async ({ page }) => {
  const { timeline, props } = await open(page, 'editor-effects');
  await select(timeline, page, /^Image\b/);
  const group = props.getByRole('group', { name: 'Mask' });
  await expect(group.getByRole('button', { name: /Mask type/ })).toContainText('Ellipse');
  await expect(group.getByRole('textbox', { name: 'Feather' })).toHaveValue('0');
});
