import { expect, test } from '@playwright/test';

// C9 on the live app (MinimapLive): dragging in the minimap pans the canvas; hidden below a 1100px window width.
const URL = '/?fixture=canvas-app-view&source=live';

test('C9 live: the minimap is hidden below a 1100px window width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(URL);
  const minimap = page.getByLabel('Canvas overview', { exact: true });
  await expect(minimap).toBeVisible();
  await page.setViewportSize({ width: 1099, height: 900 });
  await expect(minimap).toHaveCount(0);
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(minimap).toBeVisible();
});

test('C9 live: dragging in the minimap pans the canvas', async ({ page }) => {
  await page.goto(URL);
  const view = page.locator('[data-minimap-view]');
  await view.waitFor();
  const flow = page.locator('.react-flow__viewport');
  const before = await flow.getAttribute('style');
  const box = await view.boundingBox();
  if (box === null) throw new Error('no minimap view');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 10, y + 5, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => flow.getAttribute('style')).not.toBe(before);
  const after = await view.boundingBox();
  expect(after?.x).toBeGreaterThan(box.x);
});
