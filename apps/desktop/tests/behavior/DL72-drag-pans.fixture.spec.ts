import { expect, test, type Page } from '@playwright/test';

// DL-72 (headless, live-seeded fixture): a drag on the empty pane pans and selects nothing; Shift+drag draws no
// marquee; Shift+click selects two nodes; V and H do nothing; a plain wheel pans, ⌘/Ctrl+wheel zooms.
const viewport = (page: Page) => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
const scale = async (page: Page) => Number(/scale\(([\d.]+)\)/.exec(await viewport(page))?.[1] ?? 'NaN');

async function ready(page: Page): Promise<{ x: number; y: number }> {
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
  await expect.poll(() => scale(page)).toBe(1);
  const flow = (await page.locator('.react-flow').boundingBox())!;
  return { x: flow.x + 24, y: flow.y + 88 };
}

test('DL72 a drag on the empty pane moves the viewport and selects nothing', async ({ page }) => {
  const p = await ready(page);
  const before = await viewport(page);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 60, p.y + 40, { steps: 6 });
  await page.mouse.up();
  expect(await viewport(page)).not.toBe(before);
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(0);
});

test('DL72 Shift+drag draws no selection rectangle', async ({ page }) => {
  const p = await ready(page);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(p.x + 200, p.y + 120, { steps: 6 });
  await expect(page.locator('.react-flow__selection')).toHaveCount(0);
  await page.mouse.up();
  await page.keyboard.up('Shift');
});

test('DL72 Shift+click on two nodes selects both', async ({ page }) => {
  await ready(page);
  // Fit and zoom out so the nodes sit inside the pane, then click the top padding of two of them.
  await page.getByRole('toolbar', { name: 'Canvas tools' }).getByRole('button', { name: 'Fit to screen' }).click();
  await page.getByRole('toolbar', { name: 'Zoom' }).getByRole('button', { name: 'Zoom out' }).click();
  let prev = '';
  await expect.poll(async () => { const now = await viewport(page); const still = now === prev; prev = now; return still; }, { intervals: [300] }).toBe(true);
  const nodes = page.locator('.react-flow__node');
  const pad = async (i: number) => {
    const b = (await nodes.nth(i).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + 3 };
  };
  const a = await pad(0);
  await page.mouse.click(a.x, a.y);
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(1);
  const b = await pad(1);
  await page.keyboard.down('Shift');
  await page.mouse.click(b.x, b.y);
  await page.keyboard.up('Shift');
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(2);
});

test('DL72 V and H do nothing', async ({ page }) => {
  await ready(page);
  const before = await viewport(page);
  await page.keyboard.press('v');
  await page.keyboard.press('h');
  expect(await viewport(page)).toBe(before);
  await expect(page.getByRole('toolbar', { name: 'Canvas tools' }).locator('[aria-pressed]')).toHaveCount(0);
});

test('DL72 a plain wheel pans; ⌘/Ctrl+wheel zooms', async ({ page }) => {
  const p = await ready(page);
  await page.mouse.move(p.x, p.y);
  const before = await viewport(page);
  await page.mouse.wheel(0, 120);
  await expect.poll(() => viewport(page)).not.toBe(before);
  expect(await scale(page)).toBe(1);

  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await expect.poll(() => scale(page)).toBeGreaterThan(1);
});
