import { expect, test, type Page } from '@playwright/test';

// DL-134 E6-T03: graphics, stickers and an imported image from the Media panel; fill edited in Properties; one undo step per change; persists across Canvas.
test.use({ viewport: { width: 1440, height: 900 } });

const imports = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Array<{ type: string; payload: unknown }> }).__kineFixtureCommands.filter((c) => c.type === 'media.import').map((c) => c.payload));

test('Insert a graphic, a sticker and an image, edit the fill, undo each, persist across Canvas', async ({ page }) => {
  await page.goto('/?fixture=editor-film&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  const props = editor.getByRole('region', { name: 'Properties' });
  const centre = () => editor.getByRole('img', { name: 'Preview' }).evaluate((c: HTMLCanvasElement) => Array.from(c.getContext('2d')!.getImageData(Math.round(c.width / 2), Math.round(c.height / 2), 1, 1).data));

  await editor.getByRole('tab', { name: 'Graphics' }).click();
  const rect = editor.getByRole('grid', { name: 'Graphics' }).getByRole('row', { name: 'Rectangle' });
  await rect.focus();
  await page.keyboard.press('Enter');
  const clip = timeline.getByRole('button', { name: 'Rectangle' });
  await expect(clip).toBeVisible();
  await expect(clip).toHaveAttribute('aria-pressed', 'true');
  await expect(timeline.getByRole('button', { name: 'Hide Overlay 1' })).toBeVisible();

  const fill = props.getByRole('textbox', { name: 'Fill' });
  await expect(fill).toBeVisible();
  await fill.fill('#00ff00');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await centre()).slice(0, 3)).toEqual([0, 255, 0]);

  // Stickers: search "star" leaves one item; Enter places it on the same row after the Rectangle (span free) or on a new top row.
  await editor.getByRole('tab', { name: 'Stickers' }).click();
  await editor.getByRole('searchbox', { name: 'Search stickers' }).fill('star');
  const stickers = editor.getByRole('grid', { name: 'Stickers' }).getByRole('row');
  await expect(stickers).toHaveCount(1);
  await stickers.first().focus();
  await page.keyboard.press('Enter');
  await expect(timeline.getByRole('button', { name: 'Star' })).toBeVisible();

  // Image: the import is recorded with the editor target and the clip appears.
  await editor.getByRole('tab', { name: 'Media' }).click();
  await editor.getByRole('button', { name: 'Add image…' }).click();
  await expect(timeline.getByRole('button', { name: 'Image 1' })).toBeVisible();
  expect((await imports(page)).at(-1)).toMatchObject({ target: { editor: true }, kind: 'image', role: 'reference' });

  // One undo step per change: the image, the star, the fill, then the rectangle.
  await timeline.getByRole('button', { name: 'Image 1' }).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(timeline.getByRole('button', { name: 'Image 1' })).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(timeline.getByRole('button', { name: /^Star/ })).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(timeline.getByRole('button', { name: 'Rectangle' })).toBeVisible();
  await expect.poll(async () => (await centre()).slice(0, 3)).toEqual([255, 255, 255]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(timeline.getByRole('button', { name: 'Rectangle' })).toHaveCount(0);

  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(timeline.getByRole('button', { name: 'Image 1' })).toBeVisible();

  // Canvas and back: all three persist.
  await editor.getByRole('radio', { name: 'Canvas' }).click({ force: true });
  await page.getByRole('radio', { name: 'Editor' }).click({ force: true });
  for (const name of ['Rectangle', 'Star', 'Image 1']) await expect(timeline.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible({ timeout: 15_000 });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
