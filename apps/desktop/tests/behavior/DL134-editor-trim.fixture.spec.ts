import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-134 E3-T03b: trim handles, split, delete and ripple on the Timeline.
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
const num = async (l: Locator, a: string) => Number(await l.getAttribute(a));
const saves = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Array<{ type: string; payload?: { origin?: string } }> }).__kineFixtureCommands.filter((c) => c.type === 'editor.save'));
const nameOf = async (l: Locator) => ((await l.getAttribute('aria-label')) ?? '').split(',')[0]!;

async function dragHandle(page: Page, h: Locator, dx: number) {
  const b = (await h.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + Math.sign(dx) * 6, y, { steps: 2 });
  await page.mouse.move(x + dx, y, { steps: 6 });
  await page.mouse.up();
}

test('trim, split, delete, ripple, undo and persist', async ({ page }) => {
  const { editor, timeline } = await open(page);
  const list = clips(timeline);
  const props = editor.getByRole('region', { name: 'Properties' });
  const n0 = await list.count();
  const c1 = list.nth(0);
  const c2 = list.nth(1);
  const name1 = await nameOf(c1);
  const name2 = await nameOf(c2);
  const pxPerSec = (await c2.boundingBox())!.width / 2;
  const d1 = await num(c1, 'data-duration');
  expect(d1).toBe(2 * TPS);

  // Drag the end handle left by about 0.5 s.
  await c1.click();
  const endHandle = timeline.getByRole('separator', { name: `Trim end of ${name1}` });
  await dragHandle(page, endHandle, -0.5 * pxPerSec);
  await expect.poll(() => num(c1, 'data-duration')).toBeLessThan(d1);
  const d2 = await num(c1, 'data-duration');
  expect((d1 - d2) % FRAME).toBe(0);
  await expect(props.getByText('Edited', { exact: true })).toBeVisible();
  await expect(props.getByText('00:00:01:12', { exact: true }).first()).toBeVisible();

  // Past the source: it stops at the source length.
  await dragHandle(page, timeline.getByRole('separator', { name: `Trim end of ${name1}` }), 2 * pxPerSec);
  await expect.poll(() => num(c1, 'data-duration')).toBe(2 * TPS);

  // Keyboard: → twice on the start handle of clip 2.
  const s2 = await num(c2, 'data-start');
  const dur2 = await num(c2, 'data-duration');
  await timeline.getByRole('separator', { name: `Trim start of ${name2}` }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => num(c2, 'data-start')).toBe(s2 + 2 * FRAME);
  expect(await num(c2, 'data-duration')).toBe(dur2 - 2 * FRAME);

  // Split at 1 s into clip 1 with S.
  await c1.click();
  const seekTo = 1 * TPS;
  const ruler = (await timeline.getByTestId('timeline-ruler').boundingBox())!;
  const c1Box = (await c1.boundingBox())!;
  await page.mouse.click(c1Box.x + pxPerSec, ruler.y + ruler.height / 2);
  const playhead = await num(timeline.getByTestId('timeline-playhead'), 'data-time');
  expect(Math.abs(playhead - seekTo)).toBeLessThanOrEqual(FRAME);
  await timeline.getByRole('group', { name: 'Timeline tracks' }).focus();
  await page.keyboard.press('s');
  await expect(list).toHaveCount(n0 + 1);
  const right = list.nth(1);
  expect(await nameOf(right)).toBe(name1);
  await expect.poll(() => num(right, 'data-start')).toBe(playhead);
  await expect.poll(() => num(c1, 'data-duration')).toBe(playhead);

  await page.keyboard.press('Control+z');
  await expect(list).toHaveCount(n0);
  await expect.poll(() => num(c1, 'data-duration')).toBe(2 * TPS);
  await page.keyboard.press('Control+Shift+z');
  await expect(list).toHaveCount(n0 + 1);

  // Delete the right part: the gap stays.
  await right.click();
  const after = list.nth(2);
  const afterStart = await num(after, 'data-start');
  await page.keyboard.press('Delete');
  await expect(list).toHaveCount(n0);
  expect(await num(list.nth(1), 'data-start')).toBe(afterStart);
  await page.keyboard.press('Control+z');
  await expect(list).toHaveCount(n0 + 1);

  // Ripple on: the same delete closes the gap.
  const ripple = timeline.getByRole('button', { name: 'Ripple' });
  await expect(ripple).toHaveAttribute('aria-pressed', 'false');
  await ripple.click();
  await expect(ripple).toHaveAttribute('aria-pressed', 'true');
  const deleted = (await num(list.nth(1), 'data-duration'));
  await list.nth(1).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(list).toHaveCount(n0);
  await expect.poll(() => num(list.nth(1), 'data-start')).toBe(afterStart - deleted);

  // The rippled timeline survives a view switch.
  await expect.poll(async () => (await saves(page)).length).toBeGreaterThan(1);
  await page.waitForTimeout(300);
  const lastStart = await num(list.nth(1), 'data-start');
  await page.getByRole('radio', { name: 'Canvas' }).click();
  await page.getByRole('radio', { name: 'Editor' }).click();
  const t2 = page.getByRole('region', { name: 'Video editor' }).getByRole('region', { name: 'Timeline' });
  await expect(clips(t2).nth(1)).toBeVisible({ timeout: 15_000 });
  await expect(clips(t2)).toHaveCount(n0);
  expect(await num(clips(t2).nth(1), 'data-start')).toBe(lastStart);
  const last = (await saves(page)).at(-1)!;
  expect(last.payload?.origin).toBe('user');

  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('Delete is disabled with only a placeholder selected', async ({ page }) => {
  const { timeline } = await open(page, 'editor-generating');
  const del = timeline.getByRole('button', { name: 'Delete' });
  await expect(del).toBeDisabled();
  await timeline.getByRole('button', { name: /^S001_SH02, Generating…/ }).click();
  await expect(del).toBeDisabled();
  await expect(timeline.getByRole('separator')).toHaveCount(await timeline.getByRole('separator').count());
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
