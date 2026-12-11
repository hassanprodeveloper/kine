import { expect, test } from '@playwright/test';

// DL-134 (1): the shared renderer draws graphic, sticker, image and text nodes on a 640 x 360 stage; pixels are read back from the canvas. No full-frame diff (fonts differ by platform).
test.use({ viewport: { width: 800, height: 480 } });

test('graphic, sticker, rotated image and text land on the stage', async ({ page }) => {
  await page.goto('/?fixture=editor-render-golden');
  const canvas = page.locator('canvas[data-ready="true"]');
  await expect(canvas).toHaveCount(1, { timeout: 10_000 });
  const px = (x: number, y: number) =>
    canvas.evaluate(
      (c: HTMLCanvasElement, [px, py]) => Array.from(c.getContext('2d')!.getImageData(px!, py!, 1, 1).data),
      [x, y],
    );
  const near = (got: number[], want: number[], tol: number) => want.forEach((w, i) => expect(Math.abs(got[i]! - w)).toBeLessThanOrEqual(tol));

  // rectangle graphic at the left: centre (320 - 200, 180)
  near(await px(120, 180), [255, 0, 0, 255], 2);
  // star sticker at the centre
  near(await px(320, 180), [255, 255, 255, 255], 2);
  // image at the right, 45 degrees, opacity 0.5 over black: centre (520, 180)
  near(await px(520, 180), [0, 128, 0, 255], 3);
  // outside every shape
  near(await px(20, 20), [0, 0, 0, 255], 0);

  const box = JSON.parse((await canvas.getAttribute('data-text-box'))!) as { x: number; y: number; width: number; height: number };
  const lit = await canvas.evaluate((c: HTMLCanvasElement, b) => {
    const d = c.getContext('2d')!.getImageData(Math.floor(b.x), Math.floor(b.y), Math.ceil(b.width), Math.ceil(b.height)).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! > 30) n++;
    return n;
  }, box);
  expect(lit).toBeGreaterThan(50);
});
