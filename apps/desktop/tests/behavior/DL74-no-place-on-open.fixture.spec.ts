import { expect, test } from '@playwright/test';

// DL-74 (live-seeded fixture): opening a project sends no `node.place`; the stub forwards every command to `__kineFixtureLayout`.
test('DL74 opening the canvas sends no node.place', async ({ page }) => {
  const sent: string[] = [];
  await page.exposeFunction('__kineFixtureLayout', (type: string) => {
    sent.push(type);
    return [];
  });
  await page.goto('/?fixture=canvas-app-view&source=live');
  const nodes = page.locator('.react-flow__node');
  await expect(nodes.first()).toBeAttached({ timeout: 15_000 });
  // Every node has measured: each one has a non-empty box.
  await expect
    .poll(async () => {
      for (let i = 0; i < (await nodes.count()); i++) {
        const b = await nodes.nth(i).boundingBox();
        if (!b || b.width === 0 || b.height === 0) return false;
      }
      return true;
    })
    .toBe(true);
  await page.waitForTimeout(1000);
  expect(sent.filter((t) => t === 'node.place')).toEqual([]);
});
