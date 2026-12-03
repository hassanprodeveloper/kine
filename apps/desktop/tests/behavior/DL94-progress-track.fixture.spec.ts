import { expect, test } from '@playwright/test';

// DL-94 / U50: a progress fill stays inside its track.
test('DL94 tracks clip, fills stay inside, indeterminate animates transform, aria values', async ({ page }) => {
  await page.goto('/?fixture=progress-specimen');
  const tracks = page.locator('.k-progress');
  await expect(tracks).toHaveCount(7);

  for (const el of await tracks.all()) {
    expect(await el.evaluate((n) => getComputedStyle(n).overflow)).toBe('hidden');
  }

  for (const key of ['-10', '0', '50', '100', '140']) {
    const track = page.locator(`[data-specimen="${key}"] .k-progress`);
    const t = (await track.boundingBox())!;
    const f = (await page.locator(`[data-specimen="${key}"] .k-progress__fill`).boundingBox()) ?? { x: t.x, y: t.y, width: 0, height: 0 };
    expect(f.x).toBeGreaterThanOrEqual(t.x - 0.5);
    expect(f.x + f.width).toBeLessThanOrEqual(t.x + t.width + 0.5);
  }

  const fill = page.locator('[data-specimen="indeterminate"] .k-progress__fill');
  const anim = await fill.evaluate((n) => {
    const s = getComputedStyle(n);
    return { name: s.animationName, margin: s.marginLeft };
  });
  expect(anim.name).toBe('k-progress-slide');
  expect(anim.margin).toBe('0px');
  const tf = await fill.evaluate((n) => getComputedStyle(n).transform);
  expect(tf).not.toBe('none');

  const now = await page.locator('[data-specimen] .k-progress').evaluateAll((els) => els.map((e) => e.getAttribute('aria-valuenow')));
  expect(now.slice(0, 5)).toEqual(['0', '0', '50', '100', '100']);
  expect(now[5]).toBeNull();
});
