import { expect, test, type Page } from '@playwright/test';
import { exposeLayout } from './layout-hook';

// DL-74 (live-seeded fixture): Tidy up (toolbar button and ⇧T) leaves no two nodes intersecting and fits every node.
// The Node side answers `canvas.arrange` with core's `arrange` (layout-hook.ts).
type Box = { x: number; y: number; width: number; height: number };

async function ready(page: Page): Promise<void> {
  await exposeLayout(page);
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
}

async function settle(page: Page): Promise<void> {
  let prev = '';
  await expect
    .poll(async () => {
      const now = await page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
      const still = now === prev;
      prev = now;
      return still;
    }, { intervals: [300], timeout: 10_000 })
    .toBe(true);
}

async function boxes(page: Page): Promise<Box[]> {
  const nodes = page.locator('.react-flow__node');
  const out: Box[] = [];
  for (let i = 0; i < (await nodes.count()); i++) out.push((await nodes.nth(i).boundingBox())!);
  return out;
}

const intersects = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
function expectNoOverlap(bs: Box[]): void {
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) expect(intersects(bs[i]!, bs[j]!), `nodes ${i} and ${j} intersect`).toBe(false);
}

async function expectFitted(page: Page, bs: Box[]): Promise<void> {
  const pane = (await page.locator('.react-flow').boundingBox())!;
  for (const b of bs) {
    expect(b.x).toBeGreaterThanOrEqual(pane.x - 1);
    expect(b.y).toBeGreaterThanOrEqual(pane.y - 1);
    expect(b.x + b.width).toBeLessThanOrEqual(pane.x + pane.width + 1);
    expect(b.y + b.height).toBeLessThanOrEqual(pane.y + pane.height + 1);
  }
}

test('DL74 Tidy up leaves no two nodes intersecting and fits the view', async ({ page }) => {
  await ready(page);
  await page.locator('.k-ctoolbar').getByRole('button', { name: 'Tidy up' }).click();
  await settle(page);
  const bs = await boxes(page);
  expectNoOverlap(bs);
  await expectFitted(page, bs);
});

test('DL74 ⇧T does the same', async ({ page }) => {
  await ready(page);
  await page.locator('.react-flow__pane').click({ position: { x: 24, y: 88 } });
  await page.keyboard.press('Shift+T');
  await settle(page);
  const bs = await boxes(page);
  expectNoOverlap(bs);
  await expectFitted(page, bs);
});
