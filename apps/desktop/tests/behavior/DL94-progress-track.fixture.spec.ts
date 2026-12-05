import { expect, test } from '@playwright/test';

// DL-94 / U50: a progress fill stays inside its track (kit ProgressBar, U1-T08).
test('DL94 tracks clip, fills stay inside, indeterminate animates transform, aria values', async ({ page }) => {
  await page.goto('/?fixture=progress-specimen');
  const bars = page.getByRole('progressbar');
  await expect(bars).toHaveCount(7);

  for (const key of ['-10', '0', '50', '100', '140']) {
    const spec = page.locator(`[data-specimen="${key}"]`);
    const track = spec.locator('.track');
    expect(await track.evaluate((n) => getComputedStyle(n).overflow)).toBe('clip');
    const t = (await track.boundingBox())!;
    const f = (await spec.locator('.fill').boundingBox()) ?? { x: t.x, y: t.y, width: 0, height: 0 };
    expect(f.x).toBeGreaterThanOrEqual(t.x - 0.5);
    expect(f.x + f.width).toBeLessThanOrEqual(t.x + t.width + 0.5);
  }

  const ind = page.locator('[data-specimen="indeterminate"]');
  expect(await ind.locator('.track').evaluate((n) => getComputedStyle(n).overflow)).toBe('clip');
  const fill = ind.locator('.fill');
  const anim = await fill.evaluate((n) => {
    const s = getComputedStyle(n);
    return { name: s.animationName, margin: s.marginLeft };
  });
  expect(anim.name).toBe('k-progress-slide');
  expect(anim.margin).toBe('1px');
  const tf = await fill.evaluate((n) => getComputedStyle(n).transform);
  expect(tf).not.toBe('none');

  const now = await page.locator('[data-specimen]').getByRole('progressbar').evaluateAll((els) => els.map((e) => e.getAttribute('aria-valuenow')));
  expect(now.slice(0, 5)).toEqual(['0', '0', '50', '100', '100']);
  expect(now[5]).toBeNull();
  await expect(page.locator('[data-specimen="success"]').getByRole('progressbar')).toHaveAttribute('data-tone', 'success');
});
