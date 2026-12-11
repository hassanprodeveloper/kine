import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-134 E3-T04: add, remove, mute and hide tracks, preview layering, and user markers on the Timeline.
test.use({ viewport: { width: 1440, height: 900 } });

async function open(page: Page) {
  await page.goto('/?fixture=editor-film&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  return { editor, timeline };
}
const clips = (t: Locator) => t.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ });
const asset = (editor: Locator) => editor.getByRole('img', { name: 'Preview' }).getAttribute('data-frame-asset');

async function drag(page: Page, from: Locator, dx: number, toY: number) {
  const b = (await from.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + Math.sign(dx) * 8, toY, { steps: 2 });
  await page.mouse.move(x + dx, toY, { steps: 6 });
  await page.mouse.up();
}

test('tracks: add, layer, hide, mute, remove, undo, markers, persistence', async ({ page }) => {
  const { editor, timeline } = await open(page);
  const list = clips(timeline);
  const c1 = timeline.getByRole('button', { name: (await list.nth(0).getAttribute('aria-label'))!, exact: true });
  const c2 = timeline.getByRole('button', { name: (await list.nth(1).getAttribute('aria-label'))!, exact: true });
  const clipCount = await list.count();
  const seekStart = async () => {
    await timeline.getByRole('group', { name: 'Timeline tracks' }).focus();
    await page.keyboard.press('Home');
  };

  // Add tracks.
  const add = (name: string) => timeline.getByRole('button', { name: 'Add track' }).click().then(() => page.getByRole('menuitem', { name }).click());
  await add('Overlay track');
  await expect(timeline.getByText('Overlay 1', { exact: true })).toBeVisible();
  await add('Audio track');
  await expect(timeline.getByText('Audio 1', { exact: true })).toBeVisible();
  const heads = await timeline.locator('[data-track-row]').count();
  expect(heads).toBe(3);
  const rowY = async (i: number) => {
    const b = (await timeline.locator(`[data-track-row="${i}"]`).boundingBox())!;
    return b.y + b.height / 2;
  };
  expect(await rowY(0)).toBeLessThan(await rowY(1));

  // Layering: clip 2 on Overlay 1 over clip 1's time.
  await seekStart();
  const base = await asset(editor);
  expect(base).toBeTruthy();
  const dx = (await c1.boundingBox())!.x - (await c2.boundingBox())!.x;
  await drag(page, c2, dx, await rowY(0));
  await expect.poll(async () => (await timeline.locator('[data-track-row="0"]').getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).count())).toBe(1);
  await seekStart();
  await expect.poll(() => asset(editor)).not.toBe(base);
  expect(await asset(editor)).toBeTruthy();
  await timeline.getByRole('button', { name: 'Hide Overlay 1' }).click();
  await expect(timeline.getByRole('button', { name: 'Hide Overlay 1' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => asset(editor)).toBe(base);

  // Mute and Main.
  await timeline.getByRole('button', { name: 'Mute Main' }).click();
  await expect(timeline.getByRole('button', { name: 'Mute Main' })).toHaveAttribute('aria-pressed', 'true');
  await expect(timeline.getByRole('button', { name: 'Remove Main' })).toHaveCount(0);

  // Remove Overlay 1 takes its clip; undo brings both back.
  await timeline.getByRole('button', { name: 'Remove Overlay 1' }).click();
  await expect(timeline.getByText('Overlay 1', { exact: true })).toHaveCount(0);
  await expect(list).toHaveCount(clipCount - 1);
  await page.keyboard.press('Control+z');
  await expect(timeline.getByText('Overlay 1', { exact: true })).toBeVisible();
  await expect(list).toHaveCount(clipCount);

  // Markers at 00:00:01:00.
  await timeline.getByRole('group', { name: 'Timeline tracks' }).focus();
  for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowRight');
  await expect(editor.getByLabel('Timecode')).toHaveText(/^00:00:01:00 /);
  const marker = timeline.getByRole('button', { name: 'Marker 1, 00:00:01:00' });
  await page.keyboard.press('m');
  await expect(marker).toBeVisible();
  await page.keyboard.press('m');
  await expect(marker).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(marker).toBeVisible();
  await seekStart();
  await marker.click();
  await expect(editor.getByLabel('Timecode')).toHaveText(/^00:00:01:00 /);

  // Persistence across a view switch.
  await page.waitForTimeout(300);
  await page.getByRole('radio', { name: 'Canvas' }).click();
  await page.getByRole('radio', { name: 'Editor' }).click();
  await expect(clips(editor.getByRole('region', { name: 'Timeline' })).first()).toBeVisible({ timeout: 15_000 });
  await expect(timeline.getByText('Overlay 1', { exact: true })).toBeVisible();
  await expect(timeline.getByText('Audio 1', { exact: true })).toBeVisible();
  await expect(timeline.getByRole('button', { name: 'Marker 1, 00:00:01:00' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
