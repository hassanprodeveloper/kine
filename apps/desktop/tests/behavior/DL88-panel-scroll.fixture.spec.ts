import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-88 (live-seeded fixture): the side panels scroll on their own; the page never scrolls and the canvas does not move.
const transform = (page: Page) => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
const pageTop = (page: Page) => page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);

async function ready(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 520 });
  await page.goto('/?fixture=scene-review&source=live');
  await expect(page.locator('.react-flow__viewport')).toBeAttached({ timeout: 15_000 });
  const detail = page.getByRole('complementary', { name: 'Scene details' });
  await expect(detail).toBeVisible();
  await expect(detail.locator('[data-part="section"], h2, button').first()).toBeVisible();
}

/** Wheel over the element's centre; returns its scrollTop before and after a down and an up wheel. */
async function wheelOver(page: Page, target: string | Locator): Promise<{ moved: number; back: number }> {
  const el = (typeof target === 'string' ? page.locator(target) : target).first();
  const box = (await el.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const top = () => el.evaluate((n) => n.scrollTop);
  const t0 = await top();
  await page.mouse.wheel(0, 300);
  await expect.poll(top).toBeGreaterThan(t0);
  const moved = await top();
  await page.mouse.wheel(0, -300);
  await expect.poll(top).toBeLessThan(moved);
  return { moved, back: await top() };
}

test('DL88 a wheel over the scene panel scrolls it, not the page or the canvas', async ({ page }) => {
  await ready(page);
  const before = await transform(page);
  const scroller = page.getByRole('complementary', { name: 'Scene details' }).locator('xpath=ancestor-or-self::*[contains(@class,"right")][1]');
  const r = await wheelOver(page, scroller);
  expect(r.moved).toBeGreaterThan(0);
  expect(await pageTop(page)).toBe(0);
  expect(await transform(page)).toBe(before);
});

test('DL88 a wheel over the Outline aside scrolls it, not the page or the canvas', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 1440, height: 260 });
  const before = await transform(page);
  const r = await wheelOver(page, 'aside[aria-label="Outline"]');
  expect(r.moved).toBeGreaterThan(0);
  expect(await pageTop(page)).toBe(0);
  expect(await transform(page)).toBe(before);
});

test('DL88 a wheel over the pane still pans', async ({ page }) => {
  await ready(page);
  const before = await transform(page);
  const flow = (await page.locator('.react-flow').boundingBox())!;
  await page.mouse.move(flow.x + 24, flow.y + 88);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => transform(page)).not.toBe(before);
  expect(await pageTop(page)).toBe(0);
});
