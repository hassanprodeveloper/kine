import { expect, test } from '@playwright/test';

// DL-91 (headless, live-seeded `canvas-full-pipeline`): the Scenes footer counts approved scenes, an approval raises it, and a
// 120-character slugline does not make the list scroll sideways.
test.use({ viewport: { width: 3528, height: 1560 } });

test('DL91 Scenes footer reads "<n> scenes · <a> of <n> approved"; approving raises it; the list has no sideways scroll', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const node = page.getByTestId('scenes-node');
  await expect(node).toContainText('6 scenes · 3 of 6 approved', { timeout: 15_000 });

  const list = node.getByTestId('scenes-list');
  // Rows with a port draw it 6px past the edge (the reference), so `scrollWidth` exceeds `clientWidth`; the list clips it (`overflow-x: hidden`) so the user cannot scroll sideways.
  expect(await list.evaluate((el) => getComputedStyle(el).overflowX)).toBe('hidden');
  await expect(node.getByTestId('scene-row').last()).toContainText('EXT. THE LONG HARBOUR');
  // The long title truncates inside its row instead of widening it.
  const lastRow = node.getByTestId('scene-row').last();
  const fits = await lastRow.getByText('EXT. THE LONG HARBOUR').first().evaluate((title, row) => {
    return title.getBoundingClientRect().right <= row.getBoundingClientRect().right && title.scrollWidth > title.clientWidth;
  }, await lastRow.elementHandle());
  expect(fits).toBe(true);

  // Approve S05 (seed id 54) through the stub port: its `scene.upserted` event sets `approved_at`.
  const ulid = (n: number): string => `01JFX${String(n).padStart(21, '0')}`;
  await page.evaluate(
    ([projectId, sceneId]) => (window as unknown as { kine: { post(m: unknown): void } }).kine.post({ kind: 'command', id: 'dl91', type: 'scene.approve', stream: `project:${projectId}`, payload: { sceneId } }),
    [ulid(1), ulid(54)] as const,
  );
  await expect(node).toContainText('6 scenes · 4 of 6 approved');
});
