import { expect, test, type Page } from '@playwright/test';

// C7 on the live-seeded canvas (port of the app-launching C7-live-lod-script-scenes.spec.ts): at 100% the Script and
// Scenes nodes render their body; below 40% zoom they render their header only (icon, title, badge).

/** Children of each node frame inside the test id, other than its handles and header. */
const census = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((root) => {
    const node = root.querySelector<HTMLElement>('[data-kind]')!;
    return {
      lod: node.hasAttribute('data-lod'),
      extra: Array.from(node.children)
        .filter((c) => !c.matches('[data-handle], [data-part="head"]'))
        .map((c) => c.className),
      title: node.querySelector('[data-part="head"] [data-part="title"]')?.textContent ?? null,
      badge: node.querySelector('[data-part="head"] [data-part="badge"]') !== null,
      icon: node.querySelector('[data-part="head"] svg') !== null,
    };
  });

const zoom = (page: Page): Promise<number> =>
  page.locator('.react-flow__viewport').evaluate((el) => Number(/scale\(([\d.]+)\)/.exec((el as HTMLElement).style.transform)?.[1] ?? 'NaN'));

test('C7 live-seeded: below 40% zoom the Script and Scenes nodes render their header only', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.getByTestId('scenes-node').getByTestId('scene-row').first()).toBeVisible();
  await expect(page.getByTestId('script-preview')).toBeVisible();
  for (const id of ['script-node', 'scenes-node']) {
    const full = await census(page, id);
    expect(full.lod).toBe(false);
    expect(full.extra.length).toBeGreaterThan(0);
  }

  // Zoom out with the wheel over an empty part of the canvas until the viewport is below 40%.
  const pane = page.getByTestId('root-canvas');
  const box = (await pane.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  // DL-72: a plain wheel pans; Ctrl+wheel zooms.
  await page.keyboard.down('Control');
  for (let i = 0; i < 20 && (await zoom(page)) >= 0.4; i++) await page.mouse.wheel(0, 400);
  await page.keyboard.up('Control');
  expect(await zoom(page)).toBeLessThan(0.4);

  await expect(page.getByTestId('script-preview')).toHaveCount(0);
  await expect(page.getByTestId('scene-row')).toHaveCount(0);
  expect(await census(page, 'script-node')).toEqual({ lod: true, extra: [], title: 'Script', badge: true, icon: true });
  expect(await census(page, 'scenes-node')).toEqual({ lod: true, extra: [], title: 'Scenes', badge: true, icon: true });
});
