import { expect, test } from '@playwright/test';
import { openHomeA } from './home-a';

// U11 (DL-130): references reorder by dragging horizontally; a tile has no badge until hovered (a plain Reference tag), and the strip shows no scrollbar.
test('U11 dragging a reference tile moves it along the strip', async ({ page }) => {
  await openHomeA(page);
  const rows = page.getByRole('grid', { name: 'References' }).getByRole('row');
  const before = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-ref')));
  const from = (await rows.nth(0).boundingBox())!;
  const to = (await rows.nth(2).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width * 0.8, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
  const after = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-ref')));
  expect(after).not.toEqual(before);
  expect(after[0]).not.toBe(before[0]);
  expect([...after].sort()).toEqual([...before].sort());
});

test('U11 the references strip has no scrollbar and a plain Reference tag is hidden until hover', async ({ page }) => {
  await openHomeA(page);
  const list = page.getByRole('grid', { name: 'References' });
  expect(await list.evaluate((e) => getComputedStyle(e).scrollbarWidth)).toBe('none');
  const tag = page.locator('[data-ref="r3"] [data-testid="ref-tag"]');
  await expect(tag).toHaveCSS('opacity', '0');
  await page.locator('[data-ref="r3"]').hover();
  await expect(tag).toHaveCSS('opacity', '1');
});
