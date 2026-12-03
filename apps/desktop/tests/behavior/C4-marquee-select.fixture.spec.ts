import { expect, test, type Page } from '@playwright/test';

// C4 (DL-72): the marquee is gone. Replaces the Select/Hand marquee spec; the drag, Shift and wheel behavior is in
// DL72-drag-pans.fixture.spec.ts. Here: a plain drag on the empty pane draws no marquee and the node selection stays empty.
const transform = (page: Page) => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);

test('C4 a drag on the empty canvas pans and draws no marquee', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
  const flow = (await page.locator('.react-flow').boundingBox())!;
  const before = await transform(page);
  await page.mouse.move(flow.x + 24, flow.y + 88);
  await page.mouse.down();
  await page.mouse.move(flow.x + 104, flow.y + 148, { steps: 8 });
  await expect(page.locator('.react-flow__selection')).toHaveCount(0);
  await page.mouse.up();
  expect(await transform(page)).not.toBe(before);
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(0);
});
