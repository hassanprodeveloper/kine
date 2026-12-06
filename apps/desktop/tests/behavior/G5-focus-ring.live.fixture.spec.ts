import { expect, test } from '@playwright/test';

// G5 on the live screens (canvas, Home, setup, Providers, Skills): every focusable element shows the 2px focus-ring, 2px offset.
const SCREENS = ['canvas-full-pipeline', 'canvas-app-view', 'home-a-history', 'home-a-empty', 'setup-a1-welcome', 'setup-a3-providers', 'providers-list', 'skills-list-editor'];

for (const screen of SCREENS) {
  test(`G5 ${screen}: every tab stop draws the focus ring`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/?fixture=${screen}&source=live`);
    await page.waitForLoadState('networkidle');
    await page.locator('button, [tabindex="0"], a[href], input').first().waitFor();
    const ring = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--focus-ring').trim());
    let stops = 0;
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const r = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        if (el.tagName === 'TEXTAREA' && el.closest('.k-composer')) return null; // U11 (owner, 2026-12-06): the prompt box draws no ring; focus shows as its border colour
        const target = el.classList.contains('react-aria-Input') || el.classList.contains('react-aria-TextArea') ? el : (el.tagName === 'TEXTAREA' ? el.closest('.k-composer, .k-input') : el.closest('.k-input')) ?? el;
        const cs = getComputedStyle(target);
        const hex = (c: string) => '#' + (c.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
        return { selectedRow: target.hasAttribute('data-selected') && target.classList.contains('react-aria-TreeItem'), who: target.outerHTML.slice(0, 80), style: cs.outlineStyle, width: cs.outlineWidth, offset: cs.outlineOffset, color: hex(cs.outlineColor), inset: Array.from(target.classList).some((c) => /^react-aria-(Tab|Tag|TagGroup|ListBox|ListBoxItem|GridList|GridListItem|Table|Row|Cell|Column|Tree|TreeItem)$/.test(c)) };
      });
      if (r === null) continue;
      stops++;
      expect(r, `${screen}: ${r.who}`).toMatchObject({ style: 'solid', width: '2px', offset: r.inset ? '-2px' : '2px', color: r.selectedRow ? '#ffffff' : ring.toLowerCase() }); // A-U5-T03-1: a selected kit Tree row draws its ring in --highlight-foreground (K/Tree.css:116)
    }
    expect(stops).toBeGreaterThan(0);
  });
}
