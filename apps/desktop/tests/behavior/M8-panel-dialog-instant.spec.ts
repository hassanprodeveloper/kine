import { expect, test, type Page } from '@playwright/test';
import { launchApp, openNewProject } from './live-app';

// M8: page and panel changes are instant: no transition or animation on the scene panel or the dialog.
test.describe('fixture', () => {
  test.use({ viewport: { width: 1440, height: 1640 } });

  test('M8 .k-detail, .k-scrim and .k-dialog have no transition or animation and show at full opacity', async ({ page }) => {
    await page.goto('/?fixture=scene-review');
    await page.getByRole('complementary', { name: 'Scene details' }).getByRole('button', { name: 'Approve scene' }).click();
    // Read in the same task as the click lands: the dialog must already be at its final state.
    const motion = await page.evaluate(() =>
      ['.k-detail', '.k-scrim', '.k-dialog'].map((s) => {
        const el = document.querySelector(s);
        if (el === null) return { s, present: false, still: false, opacity: '' };
        const cs = getComputedStyle(el);
        const noTransition = cs.transitionDuration.split(',').every((d) => parseFloat(d) === 0);
        const noAnimation = cs.animationName.split(',').every((n) => n.trim() === 'none');
        return { s, present: true, still: noTransition && noAnimation && el.getAnimations().length === 0, opacity: cs.opacity };
      }),
    );
    for (const m of motion) expect(m).toEqual({ s: m.s, present: true, still: true, opacity: '1' });
  });
});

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
    const inspector = await stillAfter(page, { selection: { kind: 'node', id: 'n1' }, rightPanel: 'inspector' }, ['aside[aria-label="Outline"]', '.k-inspector']);
    for (const m of inspector) expect(m).toEqual({ s: m.s, present: true, still: true, opacity: '1' });
    const scene = await stillAfter(page, { selection: { kind: 'scene', id: 's1' }, rightPanel: 'scene' }, ['.k-detail']);
    for (const m of scene) expect(m).toEqual({ s: m.s, present: true, still: true, opacity: '1' });
    await stillAfter(page, { selection: null, rightPanel: null }, []);
    await expect(page.locator('.k-inspector, .k-detail')).toHaveCount(0);
  } finally {
    await live.close();
  }
});

// U26 on the live ProjectScreen (live-seeded fixture): the Outline/Assets and Canvas/List switches and Share render as
// drawn and do nothing: no command goes out, the drawn item stays on, the open panel stays.
test('M8 live-seeded: the shell switches and Share are inert', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector).toBeVisible();
  for (const name of ['Assets', 'List', 'Share']) await page.getByRole('button', { name, exact: true }).click();
  for (const name of ['Outline', 'Canvas']) await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  for (const name of ['Assets', 'List']) await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(inspector).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __kineFixtureCommands: unknown[] }).__kineFixtureCommands)).toEqual([]);
});
