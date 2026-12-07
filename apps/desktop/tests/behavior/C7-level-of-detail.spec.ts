import { expect, test, type Page } from '@playwright/test';

// C7: below 40% zoom nodes render the header only (icon, title, badge): no video cards, thumbnails or images.
// Presentational fixture: the zoom comes in as `&zoom=<level>`.
const census = (page: Page) =>
  page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-node]'));
    return {
      nodes: nodes.length,
      lod: nodes.filter((n) => n.hasAttribute('data-lod')).length,
      // Children other than the handles and the header.
      extra: nodes.flatMap((n) => Array.from(n.children).filter((c) => !c.matches('[data-handle], [data-part="head"]')).map((c) => c.className)),
      vcards: document.querySelectorAll('[data-card-state]').length,
      thumbs: document.querySelectorAll('[data-part="thumb"]').length,
      images: document.querySelectorAll('[data-node] svg:not([aria-hidden="true"]), [data-node] img, [data-part="poster"]').length,
      headsWithTitleAndBadge: nodes.filter((n) => n.querySelector('[data-part="head"] [data-part="title"]') && n.querySelector('[data-part="head"] [data-part="badge"]')).length,
    };
  });

test('C7 at 100% zoom nodes render their full body', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline');
  await page.locator('[data-node="film"]').waitFor();
  const c = await census(page);
  expect(c.lod).toBe(0);
  expect(c.vcards).toBeGreaterThan(0);
  expect(c.thumbs).toBeGreaterThan(0);
  expect(c.images).toBeGreaterThan(0);
});

test('C7 below 40% zoom every node is its header only, with no video cards, thumbnails or images', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&zoom=0.3');
  await page.locator('[data-node="film"]').waitFor();
  const c = await census(page);
  expect(c.nodes).toBe(9);
  expect(c.lod).toBe(c.nodes);
  expect(c.extra).toEqual([]);
  expect(c.vcards).toBe(0);
  expect(c.thumbs).toBe(0);
  expect(c.images).toBe(0);
  expect(c.headsWithTitleAndBadge).toBe(c.nodes);
});
