import { expect, test } from '@playwright/test';

// W22: a Shots strip scrolls sideways on a horizontal swipe, also when the film opened zoomed out (below 40% a node is its
// header only, so the strip first appears when the user zooms in).
test.use({ viewport: { width: 3528, height: 1560 } });

test('W22 the strip scrolls sideways after zooming in from the header-only level', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live&zoom=0.3');
  await expect(page.getByTestId('shots-strip')).toHaveCount(0);
  const zoomIn = page.getByRole('button', { name: /zoom in/i });
  for (let i = 0; i < 6 && (await page.getByTestId('shots-strip').count()) === 0; i++) await zoomIn.click();
  const strip = page.getByTestId('shots-strip').nth(1);
  await expect(strip).toBeVisible();
  const box = (await strip.boundingBox())!;
  await page.mouse.move(box.x + Math.min(box.width / 2, 300), box.y + box.height / 2);
  const viewport = page.locator('.react-flow__viewport');
  const before = await viewport.getAttribute('style');
  await page.mouse.wheel(240, 0);
  await expect.poll(() => strip.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
  // The swipe moves the strip, not the canvas.
  expect(await viewport.getAttribute('style')).toBe(before);
});

test('W22 a slightly diagonal trackpad swipe over the strip scrolls it and does not pan the canvas', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const strip = page.getByTestId('shots-strip').nth(1);
  await expect(strip).toBeVisible({ timeout: 15_000 });
  const box = (await strip.boundingBox())!;
  const viewport = page.locator('.react-flow__viewport');
  const before = await viewport.getAttribute('style');
  await page.mouse.move(box.x + Math.min(box.width / 2, 300), box.y + box.height / 2);
  // A thumb swipe is rarely level: more across than down, but with some vertical part, and sometimes the reverse at its start.
  for (const [dx, dy] of [[10, 14], [60, 20], [90, 30], [80, 12]] as const) await page.mouse.wheel(dx, dy);
  await expect.poll(() => strip.evaluate((e) => e.scrollLeft)).toBeGreaterThan(100);
  expect(await viewport.getAttribute('style')).toBe(before);
});
