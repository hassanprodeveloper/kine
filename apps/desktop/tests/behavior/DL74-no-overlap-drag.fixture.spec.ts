import { expect, test } from '@playwright/test';
import { exposeLayout } from './layout-hook';

// DL-74 (live-seeded fixture): dropping a node on another moves it to the nearest free spot (core's `resolveOverlap`
// answers `node.place` on the Node side), so the two boxes no longer intersect.
type Box = { x: number; y: number; width: number; height: number };
const intersects = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('DL74 dragging a node onto another leaves the two boxes apart', async ({ page }) => {
  await exposeLayout(page);
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
  await page.getByRole('toolbar', { name: 'Canvas tools' }).getByRole('button', { name: 'Fit to screen' }).click();
  await page.getByRole('toolbar', { name: 'Zoom' }).getByRole('button', { name: 'Zoom out' }).click();
  let prev = '';
  await expect
    .poll(async () => {
      const now = await page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
      const still = now === prev;
      prev = now;
      return still;
    }, { intervals: [300] })
    .toBe(true);
  const nodes = page.locator('.react-flow__node');
  const a = nodes.nth(0);
  const b = nodes.nth(1);
  const ab = (await a.boundingBox())!;
  const bb = (await b.boundingBox())!;
  // Grab A by its top padding and drop it so its centre lands on B's centre.
  const from = { x: ab.x + ab.width / 2, y: ab.y + 3 };
  const to = { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 - (ab.height / 2 - 3) };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => intersects((await a.boundingBox())!, (await b.boundingBox())!), { timeout: 10_000 })
    .toBe(false);
});
