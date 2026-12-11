import { expect, test, type Page } from '@playwright/test';

// DL-134 (2), (7): the Preview draws every visible track with its transform and opacity; hiding a track removes it from the canvas.
test.use({ viewport: { width: 1440, height: 900 } });

async function open(page: Page) {
  await page.goto('/?fixture=editor-overlays&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  await expect(editor.getByRole('region', { name: 'Timeline' }).getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  return editor;
}

// A-E6-2: the 1280 px stage is 720 high (16:9), k = 720 / 1080; the rectangle at x -600 has its centre at 640 - 600k = 240, 360.
const RECT = { x: 240, y: 360 };
const pixel = (editor: ReturnType<Page['getByRole']>) =>
  editor.getByRole('img', { name: 'Preview' }).evaluate((c: HTMLCanvasElement, p) => Array.from(c.getContext('2d')!.getImageData(p.x, p.y, 1, 1).data), RECT);

test('overlays draw over the clip; hiding the track removes them', async ({ page }) => {
  const editor = await open(page);
  const canvas = editor.getByRole('img', { name: 'Preview' });
  await page.keyboard.press('Home');
  for (let i = 0; i < 12; i++) await editor.getByRole('button', { name: 'Next frame' }).click();
  await expect(editor.getByLabel('Timecode')).toHaveText(/^00:00:00:12 /);
  await expect(canvas).toHaveAttribute('data-frame-time', '60000');
  await expect(canvas).toHaveAttribute('data-frame-asset', 'img-fixture');
  await expect.poll(async () => (await pixel(editor)).slice(0, 3).every((v, i) => Math.abs(v - [255, 0, 0][i]!) <= 2)).toBe(true);

  await editor.getByRole('button', { name: 'Hide Overlay 1' }).click();
  await expect.poll(async () => (await pixel(editor))[0]! > 250 && (await pixel(editor))[1]! < 3 && (await pixel(editor))[2]! < 3).toBe(false);
  await expect(canvas).not.toHaveAttribute('data-frame-asset', 'img-fixture');
});
