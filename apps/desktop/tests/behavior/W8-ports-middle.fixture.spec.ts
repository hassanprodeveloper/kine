import { expect, test } from '@playwright/test';

// DL-87 (1): edge endpoints (Script -> Elements) sit at the vertical middle of both nodes (±2 px).
test('W8 Script to Elements edge endpoints are at the vertical middle of both nodes', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.locator('.react-flow__node-script')).toBeAttached({ timeout: 15_000 });
  await expect(page.locator('.react-flow__node-elements')).toBeAttached();
  const r = await page.evaluate(() => {
    const mid = (sel: string, side: 'in' | 'out') => {
      const n = document.querySelector(sel)!.getBoundingClientRect();
      const h = document.querySelector(`${sel} [data-port="${side}"]`)!.getBoundingClientRect();
      return { dy: h.top + h.height / 2 - (n.top + n.height / 2) };
    };
    return { out: mid('.react-flow__node-script', 'out'), inn: mid('.react-flow__node-elements', 'in') };
  });
  expect(Math.abs(r.out.dy)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.inn.dy)).toBeLessThanOrEqual(2);
});
