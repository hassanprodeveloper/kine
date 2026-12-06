import { expect, test, type Page } from '@playwright/test';

type Ui = { selection: { kind: string; id: string } | null; rightPanel: string | null };
type StoreWin = { __kineStore: { setState(f: (s: { ui: Ui }) => unknown): void } };

/** Sets the selection in the store, then reads each selector's motion state at the next frame (its first paint). */
const stillAfter = (page: Page, ui: Ui, selectors: string[]) =>
  page.evaluate(
    async ({ ui, selectors }) => {
      (window as unknown as StoreWin).__kineStore.setState((s) => ({ ui: { ...s.ui, ...ui } }));
      await new Promise((r) => requestAnimationFrame(r));
      return selectors.map((s) => {
        const el = document.querySelector(s);
        if (el === null) return { s, present: false, still: false, opacity: '' };
        const cs = getComputedStyle(el);
        const noTransition = cs.transitionDuration.split(',').every((d) => parseFloat(d) === 0);
        const noAnimation = cs.animationName.split(',').every((n) => n.trim() === 'none');
        return { s, present: true, still: noTransition && noAnimation && el.getAnimations().length === 0, opacity: cs.opacity };
      });
    },
    { ui, selectors },
  );

// M8 on the live-seeded project screen (port of the app-launching test in M8-panel-dialog-instant.app.spec.ts): the
// Outline aside and the inspector frame are at their final state as soon as the selection changes. The scene panel part
// is the second test below (S2-T11a).
test('M8 live-seeded: the Outline aside and the inspector open instantly', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.getByRole('complementary', { name: 'Outline' })).toBeVisible();
  await stillAfter(page, { selection: null, rightPanel: null }, []);
  await expect(page.getByRole('complementary', { name: 'Inspector' })).toHaveCount(0);
  const inspector = await stillAfter(page, { selection: { kind: 'node', id: 'n1' }, rightPanel: 'inspector' }, ['aside[aria-label="Outline"]', 'aside[aria-label="Inspector"]']);
  for (const m of inspector) expect(m).toEqual({ s: m.s, present: true, still: true, opacity: '1' });
});

// The scene panel frame (S2-T11a): on the live-seeded scene-review the scene panel frame is at its final state as soon as a
// scene is selected (no transition, no animation, opacity 1); its content follows the `scene.detail` query.
test('M8 live-seeded: the scene panel frame opens instantly', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  await expect(page.getByRole('complementary', { name: 'Scene details' })).toHaveCount(1);
  await stillAfter(page, { selection: null, rightPanel: null }, []);
  await expect(page.getByRole('complementary', { name: 'Scene details' })).toHaveCount(0);
  const panel = await stillAfter(page, { selection: { kind: 'scene', id: 's1' }, rightPanel: 'scene' }, ['aside[aria-label="Scene details"]']);
  for (const m of panel) expect(m).toEqual({ s: m.s, present: true, still: true, opacity: '1' });
});
