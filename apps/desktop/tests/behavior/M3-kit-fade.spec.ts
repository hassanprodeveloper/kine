import { expect, test } from '@playwright/test';

// M3 (DUX7) on the kit: menus, selects, combo boxes and tooltips fade in 120 ms; everything else changes colour only.
const URL = '/?fixture=ui-kit-spike';
const COLOUR = /^(background|background-color|color|border-color|fill|stroke)$/;

test('M3 kit: the Menu popover and the Tooltip fade opacity in at most 120 ms', async ({ page }) => {
  await page.goto(URL);
  await page.getByRole('button', { name: 'Actions' }).click();
  const menu = page.getByRole('menu', { name: 'Actions' });
  await menu.waitFor();
  const read = (el: Element) => {
    const cs = getComputedStyle(el);
    return { property: cs.transitionProperty, durations: cs.transitionDuration.split(',').map((d) => parseFloat(d)) };
  };
  const popover = await menu.evaluate((m) => {
    const p = m.closest('.react-aria-Popover');
    const cs = getComputedStyle(p as Element);
    return { property: cs.transitionProperty, durations: cs.transitionDuration.split(',').map((d) => parseFloat(d)) };
  });
  expect(popover.property).toBe('opacity');
  expect(Math.max(...popover.durations)).toBeGreaterThan(0);
  expect(Math.max(...popover.durations)).toBeLessThanOrEqual(0.12);
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'More options' }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const tip = page.getByRole('tooltip');
  await tip.waitFor();
  const t = await tip.evaluate(read);
  expect(t.property).toBe('opacity');
  expect(Math.max(...t.durations)).toBeGreaterThan(0);
  expect(Math.max(...t.durations)).toBeLessThanOrEqual(0.12);
});

test('M3 kit: every other transition is colour only and no animation runs', async ({ page }) => {
  await page.goto(URL);
  await page.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menu', { name: 'Actions' }).waitFor();
  const bad = await page.evaluate((src) => {
    const colour = new RegExp(src);
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll('*'))) {
      if (el.closest('.react-aria-Popover') !== null && el.classList.contains('react-aria-Popover')) continue;
      const cs = getComputedStyle(el);
      if (cs.animationName.split(',').some((n) => n.trim() !== 'none')) out.push(`animation ${String(el.className)} ${cs.animationName}`);
      const durs = cs.transitionDuration.split(',').map((d) => parseFloat(d));
      if (durs.some((d) => d > 0)) {
        const props = cs.transitionProperty.split(',').map((p) => p.trim());
        if (!props.every((p) => colour.test(p))) out.push(`transition ${String(el.className)} ${cs.transitionProperty}`);
      }
    }
    return out;
  }, COLOUR.source);
  expect(bad).toEqual([]);
});
