import { expect, test, type Page } from '@playwright/test';
import { launchApp, openNewProject, viewportZoom, type LiveApp } from './live-app';

// C1: pan and zoom are transforms only; zoom 10% to 400%. Live app (built with KINE_TEST_MODE=1).
// M4 rides along: while the canvas pans, nodes drop shadow-node.
test.describe.configure({ timeout: 60_000 });
let live: LiveApp | undefined;
test.afterEach(async () => {
  await live?.close();
  live = undefined;
});

/**
 * A point on the bare pane, away from the one Script node (a node body would take the wheel) and below the drawn
 * Canvas/List switch at the pane's top-left (canvas-app-view.html, left 16 top 16, ~46 px tall; S2-T10).
 */
async function emptyPoint(page: Page): Promise<{ x: number; y: number }> {
  const flow = (await page.locator('.react-flow').boundingBox())!;
  return { x: flow.x + 24, y: flow.y + 88 };
}

test('C1 wheel zoom stops at 400% and at 10%, and moves only the viewport transform', async () => {
  live = await launchApp();
  const { page } = live;
  await openNewProject(page, 'Zoom Film');
  await expect(page.locator('.react-flow__node[data-id]')).toHaveCount(1);
  const p = await emptyPoint(page);
  await page.mouse.move(p.x, p.y);

  for (let i = 0; i < 30; i++) await page.mouse.wheel(0, -400);
  await expect.poll(() => viewportZoom(page)).toBeCloseTo(4, 5);

  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 400);
  await expect.poll(() => viewportZoom(page)).toBeCloseTo(0.1, 5);

  // Transforms only: the viewport carries translate + scale; nothing on it or the node transitions.
  const t = await page.locator('.react-flow__viewport').evaluate((el) => ({
    transform: (el as HTMLElement).style.transform,
    transition: getComputedStyle(el).transitionDuration,
    node: getComputedStyle(document.querySelector('.react-flow__node')!).transitionDuration,
  }));
  expect(t.transform).toMatch(/^translate\(.+\) scale\(.+\)$/);
  expect(t.transition).toBe('0s');
  expect(t.node).toBe('0s');
});

test('C1 the zoom pill steps the level, clicking the value resets it to 100%, Fit refits', async () => {
  live = await launchApp();
  const { page } = live;
  await openNewProject(page, 'Pill Film');
  await expect(page.locator('.react-flow__node[data-id]')).toHaveCount(1);
  const value = page.getByRole('button', { name: 'Reset zoom to 100%' });
  await expect.poll(() => viewportZoom(page)).toBeGreaterThan(0);
  const fitted = await viewportZoom(page);

  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => viewportZoom(page)).toBeGreaterThan(fitted);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(() => viewportZoom(page)).toBeLessThan(fitted);

  // The level text follows the viewport; clicking it resets to exactly 100%.
  await value.click();
  await expect.poll(() => viewportZoom(page)).toBeCloseTo(1, 5);
  await expect(value).toHaveText('100%');

  await page.getByRole('button', { name: 'Fit to screen' }).click();
  await expect.poll(() => viewportZoom(page)).toBeCloseTo(fitted, 5);
});

test('M4 nodes drop shadow-node while the canvas pans and get it back after', async () => {
  live = await launchApp();
  const { page } = live;
  await openNewProject(page, 'Pan Film');
  const node = page.locator('.react-flow__node[data-id]').first();
  await expect(node).toBeVisible();
  const shadow = () => node.evaluate((el) => getComputedStyle(el).getPropertyValue('--shadow-node').trim());
  const resting = await shadow();
  expect(resting).not.toBe('none');

  const p = await emptyPoint(page);
  const viewport = () => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
  const before = await viewport();
  await page.mouse.move(p.x, p.y);
  await page.keyboard.down('Space'); // C2: Space held pans; a plain drag is the marquee (C4)
  await page.mouse.down();
  await page.mouse.move(p.x + 60, p.y + 40, { steps: 6 });
  await expect.poll(shadow).toBe('none');
  expect(await viewport()).not.toBe(before); // it is a pan, not a marquee
  await page.mouse.up();
  await page.keyboard.up('Space');
  await expect.poll(shadow).toBe(resting);
});
