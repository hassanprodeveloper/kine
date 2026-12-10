import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-134 E3-T02b: multi-select, drag across tracks, snapping, nudge, undo/redo and persistence on the Timeline.
test.use({ viewport: { width: 1440, height: 900 } });

const TPS = 120_000;
const FRAME = TPS / 24;

async function open(page: Page, fixture = 'editor-film') {
  await page.goto(`/?fixture=${fixture}&source=live`);
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  return { editor, timeline };
}
const clips = (t: Locator) => t.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ });
const start = async (l: Locator) => Number(await l.getAttribute('data-start'));
const saves = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Array<{ type: string; payload?: { origin?: string } }> }).__kineFixtureCommands.filter((c) => c.type === 'editor.save'));

async function drag(page: Page, from: Locator, dx: number, toY?: number) {
  const b = (await from.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + Math.sign(dx) * 8, toY ?? y, { steps: 2 });
  await page.mouse.move(x + dx, toY ?? y, { steps: 6 });
  await page.mouse.up();
}

test('select, drag, snap, overlay, nudge, undo, persist', async ({ page }) => {
  const { editor, timeline } = await open(page);
  const list = clips(timeline);
  // Locators by name: a clip moved to an overlay row changes the DOM order.
  const named = async (i: number) => timeline.getByRole('button', { name: (await list.nth(i).getAttribute('aria-label'))!, exact: true });
  const c1 = await named(0);
  const c2 = await named(1);
  const c3 = await named(2);
  const pxPerSecNow = async () => (await c2.boundingBox())!.width / 2; // a seeded clip is 2 s; fit zoom changes with the length
  let pxPerSec = await pxPerSecNow();

  // Multi-select.
  await c2.click();
  await c3.click({ modifiers: ['Shift'] });
  await expect(c2).toHaveAttribute('aria-pressed', 'true');
  await expect(c3).toHaveAttribute('aria-pressed', 'true');

  // Drag the last clip right by about 1 s (clips 2 and 3 would collide with their followers): it moves by whole frames and is saved as a user edit.
  const last = await named((await list.count()) - 1);
  const lastBefore = await start(last);
  await drag(page, last, pxPerSec);
  await expect.poll(() => start(last)).toBeGreaterThan(lastBefore);
  expect((await start(last)) % FRAME).toBe(0);
  await expect(editor.getByRole('region', { name: 'Properties' }).getByText('Edited', { exact: true })).toBeVisible();
  await expect.poll(async () => (await saves(page)).some((c) => c.payload?.origin === 'user')).toBe(true);

  pxPerSec = await pxPerSecNow();
  // Snap to the playhead: seek into the gap the last clip left, drag the clip to within 10 px of it.
  const lastMoved = await start(last);
  const ruler = (await timeline.getByTestId('timeline-ruler').boundingBox())!;
  const c1Box = (await c1.boundingBox())!;
  await page.mouse.click(c1Box.x + ((lastMoved - TPS / 2) / TPS) * pxPerSec, ruler.y + ruler.height / 2);
  const playhead = Number(await timeline.getByTestId('timeline-playhead').getAttribute('data-time'));
  expect(Math.abs(playhead - (lastMoved - TPS / 2))).toBeLessThanOrEqual(FRAME);
  const toPlayhead = ((playhead - lastMoved) / TPS) * pxPerSec;
  await drag(page, last, toPlayhead + 6);
  await expect.poll(() => start(last)).toBe(playhead);

  // Snapping off: the same drag lands off the playhead.
  await page.keyboard.press('Control+z');
  await expect.poll(() => start(last)).toBe(lastMoved);
  const toggle = timeline.getByRole('button', { name: 'Snapping' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await drag(page, last, toPlayhead + 6);
  await expect.poll(async () => (await start(last)) !== lastMoved).toBe(true);
  expect(await start(last)).not.toBe(playhead);
  await page.keyboard.press('Control+z');
  await expect.poll(() => start(last)).toBe(lastMoved);

  // A clip dropped above the top track makes "Overlay 1".
  const top = (await c1.boundingBox())!;
  await drag(page, c2, 0, top.y - 24);
  await expect(timeline.getByText('Overlay 1', { exact: true })).toBeVisible();
  expect((await c2.boundingBox())!.y).toBeLessThan((await c1.boundingBox())!.y);

  // Nudge one frame (24 fps = 5 000 ticks), undo, redo.
  const before = await start(c2);
  await c2.focus();
  await page.keyboard.press('Alt+ArrowRight');
  await expect.poll(() => start(c2)).toBe(before + 5000);
  await page.keyboard.press('Control+z');
  await expect.poll(() => start(c2)).toBe(before);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(() => start(c2)).toBe(before + 5000);

  // The edit survives a view switch (the stub keeps what was saved).
  await expect.poll(async () => (await saves(page)).length).toBeGreaterThan(1);
  await page.waitForTimeout(300);
  await page.getByRole('radio', { name: 'Canvas' }).click();
  await page.getByRole('radio', { name: 'Editor' }).click();
  await expect(clips(editor.getByRole('region', { name: 'Timeline' })).nth(1)).toBeVisible({ timeout: 15_000 });
  await expect(editor.getByRole('region', { name: 'Timeline' }).getByText('Overlay 1', { exact: true })).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('a placeholder cannot be dragged', async ({ page }) => {
  const { timeline } = await open(page, 'editor-generating');
  const slot = timeline.getByRole('button', { name: /^S001_SH02, Generating…/ });
  const before = await start(slot);
  await drag(page, slot, 120);
  expect(await start(slot)).toBe(before);
  expect((await saves(page)).length).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
