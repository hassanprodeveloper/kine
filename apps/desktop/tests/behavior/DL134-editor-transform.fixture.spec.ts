import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-134 E6-T04 (A-E6-10): click selects on the preview; handles move, scale and rotate; the Properties Transform group is the keyboard path.
test.use({ viewport: { width: 1440, height: 900 } });

const WIDTH = 1280;
const K = 720 / 1080; // A-E6-2: a 1280 px, 16:9 stage is 720 high
const RECT = { x: 640 - 600 * K, y: 360 }; // the rectangle at x -600
const saves = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Array<{ type: string }> }).__kineFixtureCommands.filter((c) => c.type === 'editor.save').length);
const num = async (field: Locator) => Number.parseFloat((await field.inputValue()).replace(/[^\d.-]/g, '').replace('−', '-'));
const centreOf = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test('select by click, move, scale and rotate with handles, and edit the transform from the keyboard', async ({ page }) => {
  await page.goto('/?fixture=editor-overlays&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  const props = editor.getByRole('region', { name: 'Properties' });
  const canvas = editor.getByRole('img', { name: 'Preview' });
  const handles = page.getByTestId('transform-handles');
  const x = props.getByRole('textbox', { name: 'Position X' });
  const y = props.getByRole('textbox', { name: 'Position Y' });
  const scale = props.getByRole('textbox', { name: 'Scale' });
  const rotation = props.getByRole('textbox', { name: 'Rotation' });
  const opacity = props.getByRole('textbox', { name: 'Opacity' });
  const pixel = (p: { x: number; y: number }) => canvas.evaluate((c: HTMLCanvasElement, q) => Array.from(c.getContext('2d')!.getImageData(Math.round(q.x), Math.round(q.y), 1, 1).data), p);
  await page.keyboard.press('Home');
  await expect(canvas).toHaveAttribute('data-frame-time', '0');

  // Click the rectangle on the preview.
  const box = (await canvas.boundingBox())!;
  const css = box.width / WIDTH; // CSS px per stage px
  await page.mouse.click(box.x + RECT.x * css, box.y + RECT.y * css);
  await expect(timeline.getByRole('button', { name: 'Rectangle' })).toHaveAttribute('aria-pressed', 'true');
  await expect(props.getByRole('group', { name: 'Transform' })).toBeVisible();
  await expect(handles).toBeVisible();
  expect(await num(x)).toBe(-600);

  // Drag inside the box by 64 CSS px right: Position X grows by 64 / css / K reference px; one undo restores it.
  const body = handles.locator('[data-handle="move"]');
  const c = await centreOf(body);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 32, c.y, { steps: 4 });
  await page.mouse.move(c.x + 64, c.y, { steps: 4 });
  await page.mouse.up();
  const moved = 64 / css / K;
  await expect.poll(async () => Math.abs((await num(x)) - (-600 + moved)) < 2).toBe(true);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => num(x)).toBe(-600);

  // A corner outward scales; the rotate handle with Shift rotates in 15 degree steps.
  const corner = handles.locator('[data-corner="2"]');
  const cc = await centreOf(corner);
  await page.mouse.move(cc.x, cc.y);
  await page.mouse.down();
  await page.mouse.move(cc.x + 20, cc.y + 20, { steps: 4 });
  await page.mouse.move(cc.x + 40, cc.y + 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => num(scale)).toBeGreaterThan(100);
  const rot = await centreOf(handles.locator('[data-handle="rotate"]'));
  await page.keyboard.down('Shift');
  await page.mouse.move(rot.x, rot.y);
  await page.mouse.down();
  await page.mouse.move(rot.x + 40, rot.y + 10, { steps: 4 });
  await page.mouse.move(rot.x + 90, rot.y + 40, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect.poll(async () => { const r = await num(rotation); return r !== 0 && r % 15 === 0; }).toBe(true);

  // Escape during a drag changes nothing and sends no editor.save.
  await page.waitForTimeout(400);
  const before = { saves: await saves(page), x: await num(x), scale: await num(scale), rotation: await num(rotation) };
  const c2 = await centreOf(handles.locator('[data-handle="move"]'));
  await page.mouse.move(c2.x, c2.y);
  await page.mouse.down();
  await page.mouse.move(c2.x + 40, c2.y + 20, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect({ saves: await saves(page), x: await num(x), scale: await num(scale), rotation: await num(rotation) }).toEqual(before);
  await expect(timeline.getByRole('button', { name: 'Rectangle' })).toHaveAttribute('aria-pressed', 'true');

  // Keyboard only: Reset, then Position X -640 puts the rectangle's centre at stage (640 - 640 K, 360), clear of the image.
  await props.getByRole('button', { name: 'Reset transform' }).click();
  await expect.poll(async () => [await num(x), await num(y), await num(scale), await num(rotation), await num(opacity)]).toEqual([0, 0, 100, 0, 100]);
  await expect(props.getByRole('button', { name: 'Reset transform' })).toBeDisabled();
  const target = { x: 640 - 640 * K, y: 360 };
  const under = await pixel(target);
  await y.focus();
  await page.keyboard.press('Shift+Tab'); // E7-T04b: the Position X keyframe toggle sits between the two fields
  await expect(props.getByRole('button', { name: 'Keyframe Position X' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(x).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('-640');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await pixel(target)).slice(0, 3)).toEqual([255, 0, 0]);
  await opacity.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('50');
  await page.keyboard.press('Enter');
  // 50 % red over the underlying pixel (the stage is transparent where nothing is drawn).
  const a0 = under[3]! / 255;
  const aOut = 0.5 + a0 * 0.5;
  const expected = [255, 0, 0].map((s, i) => Math.round((0.5 * s + a0 * 0.5 * under[i]!) / aOut)).concat(Math.round(aOut * 255));
  await expect.poll(async () => (await pixel(target)).every((v, i) => Math.abs(v - expected[i]!) <= 3)).toBe(true);
  await props.getByRole('button', { name: 'Reset transform' }).click();
  await expect.poll(async () => [await num(x), await num(opacity)]).toEqual([0, 100]);
  await expect.poll(async () => (await pixel(target)).every((v, i) => Math.abs(v - under[i]!) <= 3)).toBe(true);

  // The transform persists across Canvas and back.
  await x.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('-620');
  await page.keyboard.press('Enter');
  await expect.poll(() => num(x)).toBe(-620);
  await page.waitForTimeout(400);
  await editor.getByRole('radio', { name: 'Canvas' }).click({ force: true });
  await page.getByRole('radio', { name: 'Editor' }).click({ force: true });
  await expect(canvas).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Home');
  const box2 = (await canvas.boundingBox())!;
  await page.mouse.click(box2.x + (640 - 620 * K) * css, box2.y + RECT.y * css);
  await expect.poll(() => num(x)).toBe(-620);

  // A click on empty stage clears the selection and the handles go.
  await timeline.getByRole('button', { name: 'Hide Main' }).click();
  await page.mouse.click(box.x + 8, box.y + 8);
  await expect(handles).toHaveCount(0);
  await expect(timeline.getByRole('button', { name: 'Rectangle' })).toHaveAttribute('aria-pressed', 'false');
  await expect(props.getByText('Select a clip to see its properties')).toBeVisible();
});
