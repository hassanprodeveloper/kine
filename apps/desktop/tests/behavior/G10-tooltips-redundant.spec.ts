import { expect, test } from '@playwright/test';

// G10: a tooltip never carries information that appears nowhere else. Every tooltip text is the accessible name of its
// control (or visible text), and no element relies on a `title` attribute.
const SCREENS = ['canvas-full-pipeline', 'canvas-app-view', 'canvas-node-spec', 'home-a-history', 'home-a-empty', 'setup-a1-welcome', 'setup-a3-providers', 'providers-list', 'providers-add-dialog', 'skills-list-editor', 'scene-review'];

// A-U5-T02-4 (DECISIONS.md U5-T02 (e)): scene-review fails G10 today (orphan tooltip in ScenePanel, owner U7); the owner removes the mark when it fixes the screen.
// canvas-full-pipeline was fixed in U5-T06 (titles removed from the Generate start/end frame buttons).
const WAIVED = new Set(['scene-review']);

for (const screen of SCREENS) {
  test(`G10 ${screen}: tooltips repeat visible or labelled text; no title attributes`, async ({ page }) => {
    test.fail(WAIVED.has(screen), 'A-U5-T02-4');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/?fixture=${screen}&source=live`);
    await page.waitForLoadState('networkidle');
    const res = await page.evaluate(() => {
      // Ruling (d), DECISIONS.md U5-T02: the kit's fields add an empty `title=""` at runtime; only a non-empty title is a tooltip.
      const titles = [...document.querySelectorAll('[title]:not([title=""])')].map((e) => `${e.tagName}:${e.getAttribute('title')}`);
      const orphans: string[] = [];
      for (const tip of document.querySelectorAll('[role="tooltip"]')) {
        const text = [...tip.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join('').trim().toLowerCase();
        const owner = document.querySelector(`[aria-describedby~="${tip.id}"]`);
        const name = ((owner?.getAttribute('aria-label') ?? '') + ' ' + (owner?.textContent ?? '')).toLowerCase();
        if (owner === null || !name.includes(text)) orphans.push(text);
      }
      return { titles, orphans };
    });
    expect(res.titles).toEqual([]);
    expect(res.orphans).toEqual([]);
  });
}
