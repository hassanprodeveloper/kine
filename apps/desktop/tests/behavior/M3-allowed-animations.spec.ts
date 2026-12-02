import { expect, test } from '@playwright/test';

// DL-94 (1): k-progress-slide is the one extra keyframe, allowed only on .k-progress__fill inside a .k-progress--indeterminate track.
// M3 on the live-seeded screens (S7-T03): the only animations in the running renderer are k-slide, k-spin, color and
// background transitions, and the switch thumb. Menu and tooltip fade are allowed, not required, and are not added.
const SCREENS = ['canvas-app-view', 'scene-review', 'setup-a1-welcome', 'setup-a3-providers', 'providers-list', 'skills-list-editor', 'home-a-history'];
const ALLOWED_PROPS = /^(color|background|background-color|border-color|border-top-color|border-right-color|border-bottom-color|border-left-color|fill|stroke|outline-color|transform|all)$/;

test('M3 live-seeded: animation names are only k-slide or k-spin and transitions are color/background or the switch thumb', async ({ page }) => {
  for (const screen of SCREENS) {
    await page.goto(`/?fixture=${screen}&source=live`);
    await page.waitForLoadState('networkidle');
    const found = await page.evaluate(() => {
      const names: { name: string; ok: boolean }[] = [];
      const props: { cls: string; prop: string }[] = [];
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
        const cs = getComputedStyle(el);
        for (const n of cs.animationName.split(',').map((x) => x.trim())) if (n !== 'none') names.push({ name: n, ok: el.classList.contains('k-progress__fill') && !!el.closest('.k-progress--indeterminate') });
        const durs = cs.transitionDuration.split(',').map((d) => parseFloat(d));
        cs.transitionProperty.split(',').forEach((p, i) => {
          if ((durs[i % durs.length] ?? 0) > 0) props.push({ cls: String(el.className), prop: p.trim() });
        });
      }
      return { names, props };
    });
    for (const { name, ok } of found.names) {
      const allowed = name === 'k-slide' || name === 'k-spin' || (name === 'k-progress-slide' && ok);
      expect(allowed, `${screen} animation ${name}`).toBe(true);
    }
    for (const { cls, prop } of found.props) {
      const thumb = /k-switch/.test(cls) && prop === 'transform';
      expect(thumb || (ALLOWED_PROPS.test(prop) && prop !== 'transform' && prop !== 'all'), `${screen} .${cls} transitions ${prop}`).toBe(true);
    }
  }
});
