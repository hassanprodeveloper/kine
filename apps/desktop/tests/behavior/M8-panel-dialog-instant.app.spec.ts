import { expect, test, type Page } from '@playwright/test';
import { launchApp, openNewProject } from './live-app';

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

// M8 on the live app (Electron, `KINE_TEST_MODE=1 pnpm build` first): the project screen's Outline aside and the right
// slot (inspector frame, scene panel frame) are at their final state as soon as the selection changes.
test('M8 live: the Outline aside and the right slot open instantly', async () => {
  const live = await launchApp();
  try {
    const { page } = live;
    await openNewProject(page, 'M8 Film');
    await expect(page.getByRole('complementary', { name: 'Outline' })).toBeVisible();
    const inspector = await stillAfter(page, { selection: { kind: 'node', id: 'n1' }, rightPanel: 'inspector' }, ['aside[aria-label="Outline"]', 'aside[aria-label="Inspector"]']);
    for (const m of inspector) expect(m).toEqual({ s: m.s, present: true, still: true, opacity: '1' });
    const scene = await stillAfter(page, { selection: { kind: 'scene', id: 's1' }, rightPanel: 'scene' }, ['aside[aria-label="Scene details"]']);
    for (const m of scene) expect(m).toEqual({ s: m.s, present: true, still: true, opacity: '1' });
    await stillAfter(page, { selection: null, rightPanel: null }, []);
    await expect(page.locator('aside[aria-label="Inspector"], aside[aria-label="Scene details"]')).toHaveCount(0);
  } finally {
    await live.close();
  }
});
