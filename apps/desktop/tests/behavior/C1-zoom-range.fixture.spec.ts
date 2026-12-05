import { expect, test, type Page } from '@playwright/test';

// C1 on the live-seeded fixtures (PLAN.final S2-T19, Build amendment 3): the canvas opens at zoom 1 so the zoom pill
// reads 100 % like the reference, and the zoom value resets to 100 %. Headless replacement for the app-launching
// C1-zoom-range.spec.ts (not edited, not run).
async function scale(page: Page): Promise<number> {
  return page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
}

const transform = (page: Page) => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);

for (const screen of ['canvas-full-pipeline', 'canvas-app-view']) {
  test(`C1 ${screen} (live-seeded) opens at viewport scale 1`, async ({ page }) => {
    await page.goto(`/?fixture=${screen}&source=live`);
    await expect(page.locator('.react-flow__viewport')).toBeAttached({ timeout: 15_000 });
    await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
    await expect.poll(() => scale(page)).toBe(1);
  });
}

async function ready(page: Page): Promise<void> {
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
  await expect.poll(() => scale(page)).toBe(1);
}

/** A point on the bare pane, below the Canvas/List switch at the pane's top-left (a node body would take the wheel). */
async function emptyPoint(page: Page): Promise<{ x: number; y: number }> {
  const flow = (await page.locator('.react-flow').boundingBox())!;
  return { x: flow.x + 24, y: flow.y + 88 };
}

test('C1 canvas-app-view (live-seeded) pill reads 100 % and a click on the level resets after a zoom out', async ({ page }) => {
  await ready(page);
  const pill = page.getByRole('toolbar', { name: 'Zoom' });
  await expect(pill).toContainText('100%');
  await pill.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(() => scale(page)).toBeLessThan(1);
  await pill.getByRole('button', { name: 'Reset zoom to 100%' }).click();
  await expect.poll(() => scale(page)).toBe(1);
  await expect(pill).toContainText('100%');
});

test('C1 wheel zoom stops at 400% and at 10%, and moves only the viewport transform', async ({ page }) => {
  await ready(page);
  const p = await emptyPoint(page);
  await page.mouse.move(p.x, p.y);

  // DL-72: a plain wheel pans; ⌘/Ctrl+wheel zooms (zoomActivationKeyCode).
  await page.keyboard.down('Control');
  for (let i = 0; i < 30; i++) await page.mouse.wheel(0, -400);
  await expect.poll(() => scale(page)).toBeCloseTo(4, 5);

  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 400);
  await expect.poll(() => scale(page)).toBeCloseTo(0.1, 5);
  await page.keyboard.up('Control');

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

test('C1 Zoom in raises the level and Fit returns to the fitted level', async ({ page }) => {
  await ready(page);
  const pill = page.getByRole('toolbar', { name: 'Zoom' });
  await page.getByRole('toolbar', { name: 'Canvas tools' }).getByRole('button', { name: 'Fit to screen' }).click();
  await expect.poll(() => scale(page)).not.toBe(1);
  const fitted = await scale(page);

  await pill.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => scale(page)).toBeGreaterThan(fitted);
  await pill.getByRole('button', { name: 'Zoom out' }).click();
  await pill.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(() => scale(page)).toBeLessThan(fitted);

  await page.getByRole('toolbar', { name: 'Canvas tools' }).getByRole('button', { name: 'Fit to screen' }).click();
  await expect.poll(() => scale(page)).toBeCloseTo(fitted, 5);
});

// M4 rides along: while the canvas pans, nodes drop shadow-node (Space held pans; a plain drag is the marquee, C4).
test('M4 nodes drop shadow-node while the canvas pans and get it back after', async ({ page }) => {
  await ready(page);
  const node = page.locator('.react-flow__node').first();
  const shadow = () => node.evaluate((el) => getComputedStyle(el).getPropertyValue('--shadow-node').trim());
  const resting = await shadow();
  expect(resting).not.toBe('none');

  const p = await emptyPoint(page);
  const before = await transform(page);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(p.x + 60, p.y + 40, { steps: 6 });
  await expect.poll(shadow).toBe('none');
  expect(await transform(page)).not.toBe(before); // a pan, not a marquee
  await page.mouse.up();
  await page.keyboard.up('Space');
  await expect.poll(shadow).toBe(resting);
});
