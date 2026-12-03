import { expect, test } from '@playwright/test';

// G5: focus ring is 2px focus-ring, 2px offset, on every focusable element.
test('G5 every focusable shell element shows a 2px focus-ring outline with 2px offset', async ({ page }) => {
  await page.goto('/?fixture=shell-home');
  await page.getByRole('tab', { name: 'Home' }).waitFor();
  const ring = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--focus-ring').trim());
  const seen = new Set<string>();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      // A k-input draws the ring on its wrapper (:focus-within).
      const target = el.closest('.k-input') ?? el;
      const cs = getComputedStyle(target);
      const hex = (c: string) => '#' + (c.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
      return { who: target.outerHTML.slice(0, 60), style: cs.outlineStyle, width: cs.outlineWidth, offset: cs.outlineOffset, color: hex(cs.outlineColor) };
    });
    if (r === null) continue;
    seen.add(r.who);
    expect(r, r.who).toMatchObject({ style: 'solid', width: '2px', offset: '2px', color: ring.toLowerCase() });
  }
  expect(seen.size).toBeGreaterThan(5);
});
