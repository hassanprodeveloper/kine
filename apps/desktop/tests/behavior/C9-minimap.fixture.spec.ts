import { expect, test } from '@playwright/test';

// C9: dragging in the minimap pans the viewport; the minimap is hidden below a 1100px window width.
test('C9 the minimap is hidden below a 1100px window width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?fixture=canvas-app-view');
  const minimap = page.getByLabel('Canvas overview', { exact: true });
  await expect(minimap).toBeVisible();

  await page.setViewportSize({ width: 1099, height: 900 });
  await expect(minimap).toHaveCount(0);

  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(minimap).toBeVisible();
});

test('C9 dragging in the minimap pans the viewport', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view');
  const view = page.locator('[data-minimap-view]');
  const viewport = page.locator('[data-viewport]');
  await view.waitFor();
  const pos = () => viewport.evaluate((el) => ({ left: parseFloat((el as HTMLElement).style.left), top: parseFloat((el as HTMLElement).style.top) }));
  const before = await pos();
  const viewBefore = await view.boundingBox();
  if (viewBefore === null) throw new Error('no minimap view');

  const x = viewBefore.x + viewBefore.width / 2;
  const y = viewBefore.y + viewBefore.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 10, y + 5, { steps: 5 });
  await page.mouse.up();

  const viewAfter = await view.boundingBox();
  expect(viewAfter?.x).toBeCloseTo(viewBefore.x + 10, 0);
  expect(viewAfter?.y).toBeCloseTo(viewBefore.y + 5, 0);
  const after = await pos();
  // Moving the view right and down moves the canvas content left and up.
  expect(after.left).toBeLessThan(before.left);
  expect(after.top).toBeLessThan(before.top);
});
