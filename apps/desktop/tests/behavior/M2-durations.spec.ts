import { expect, test } from '@playwright/test';

// M2/M3: nothing animates longer than 200 ms except indeterminate progress; the only keyframes are k-spin, k-slide and (DL-94) k-progress-slide.
test('M2 M3 every stylesheet in the running renderer keeps to the motion budget', async ({ page }) => {
  await page.goto('/?fixture=');
  const found = await page.evaluate(() => {
    const ms = (v: string): number => (v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000);
    const keyframes: string[] = [];
    const long: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
      for (const rule of Array.from(sheet.cssRules)) {
        if (rule instanceof CSSKeyframesRule) keyframes.push(rule.name);
        if (!(rule instanceof CSSStyleRule)) continue;
        const st = rule.style;
        const infinite = st.animationIterationCount === 'infinite' || /infinite/.test(st.animation);
        for (const v of [st.transitionDuration, st.animationDuration].flatMap((d) => (d ? d.split(',') : []))) {
          if (v.trim() !== '' && ms(v.trim()) > 200 && !infinite) long.push(`${rule.selectorText}: ${v}`);
        }
      }
    }
    return { keyframes, long };
  });
  expect(new Set(found.keyframes)).toEqual(new Set(['k-spin', 'k-slide', 'k-progress-slide']));
  expect(found.long).toEqual([]);
});
