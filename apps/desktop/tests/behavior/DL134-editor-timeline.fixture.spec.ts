import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-134 (2), (4): the read-only Timeline: ruler, main track clips, scene labels, playhead, zoom, selection, seek.
test.use({ viewport: { width: 1440, height: 900 } });

const TICKS_PER_SECOND = 120_000;
const FRAME = TICKS_PER_SECOND / 24;

async function open(page: Page) {
  await page.goto('/?fixture=editor-film&source=live');
  const timeline = page.getByRole('region', { name: 'Video editor' }).getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  return timeline;
}

const clips = (timeline: Locator) => timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ });
const width = async (l: Locator) => (await l.boundingBox())!.width;
const playheadTime = (timeline: Locator) => timeline.getByTestId('timeline-playhead').getAttribute('data-time').then(Number);

test('the clips in film order, the scene labels, the main row, fit zoom inside the scroll area', async ({ page }) => {
  const timeline = await open(page);
  const names = await clips(timeline).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!));
  expect(names.length).toBeGreaterThanOrEqual(2);
  const order = await clips(timeline).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  // The name carries the scene label: "<name>, <scene label>".
  for (const n of names) expect(n).toMatch(/^S\d{3}_SH\d{2}_T\d{2}, S\d{2} · .+/);
  const scenes = [...new Set(names.map((n) => n.split(', ')[1]!))];
  for (const s of scenes) await expect(timeline.getByText(s, { exact: true }).first()).toBeVisible();
  await expect(timeline.getByText('Main', { exact: true })).toBeVisible();
  await expect(timeline.getByTestId('timeline-flag')).toHaveCount(scenes.length);

  const scroll = timeline.getByRole('group', { name: 'Timeline tracks' });
  const box = (await scroll.boundingBox())!;
  const last = (await clips(timeline).last().boundingBox())!;
  expect(last.x + last.width).toBeLessThanOrEqual(box.x + box.width);
  expect(await scroll.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test('keys: = zooms in, - zooms out, 0 restores fit', async ({ page }) => {
  const timeline = await open(page);
  const first = clips(timeline).first();
  const fit = await width(first);
  await timeline.getByRole('group', { name: 'Timeline tracks' }).focus();
  await page.keyboard.press('=');
  await page.keyboard.press('=');
  const zoomed = await width(first);
  expect(zoomed).toBeGreaterThan(fit * 2);
  await page.keyboard.press('-');
  const narrowed = await width(first);
  expect(narrowed).toBeLessThan(zoomed);
  expect(narrowed).toBeGreaterThan(fit);
  await page.keyboard.press('0');
  expect(Math.abs((await width(first)) - fit)).toBeLessThan(1);
  // The zoom controls: the Fit button restores fit as well.
  await page.keyboard.press('=');
  await timeline.getByRole('button', { name: 'Fit' }).click();
  expect(Math.abs((await width(first)) - fit)).toBeLessThan(1);
});

test('clicking a clip selects it alone; Enter and Space select from the keyboard', async ({ page }) => {
  const timeline = await open(page);
  const all = clips(timeline);
  await all.nth(1).click();
  await expect(all.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(timeline.locator('[role="button"][aria-pressed="true"]')).toHaveCount(1);
  await all.nth(0).focus();
  await page.keyboard.press('Enter');
  await expect(all.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(timeline.locator('[role="button"][aria-pressed="true"]')).toHaveCount(1);
  await all.nth(1).focus();
  await page.keyboard.press('Space');
  await expect(all.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(timeline.locator('[role="button"][aria-pressed="true"]')).toHaveCount(1);
});

test('Tab reaches the zoom controls, then the track area, then the clips', async ({ page }) => {
  const timeline = await open(page);
  await timeline.getByRole('slider', { name: 'Zoom' }).focus();
  await page.keyboard.press('Tab');
  await expect(timeline.getByRole('button', { name: 'Fit' })).toBeFocused();
  for (const name of ['Add track', 'Snapping', 'Split at playhead', 'Ripple']) {
    await page.keyboard.press('Tab');
    await expect(timeline.getByRole('button', { name })).toBeFocused(); // Delete is disabled without a selection and skipped
  }
  await page.keyboard.press('Tab');
  await expect(timeline.getByRole('group', { name: 'Timeline tracks' })).toBeFocused();
  for (const name of ['Mute Main', 'Hide Main']) {
    await page.keyboard.press('Tab');
    await expect(timeline.getByRole('button', { name })).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(clips(timeline).first()).toBeFocused();
});

test('clicking and dragging the ruler seeks (within one frame)', async ({ page }) => {
  const timeline = await open(page);
  const second = (await clips(timeline).nth(1).boundingBox())!;
  const ruler = (await timeline.getByTestId('timeline-ruler').boundingBox())!;
  const fitWidth = await width(clips(timeline).first());
  await page.mouse.click(second.x, ruler.y + ruler.height / 2);
  // The second clip starts one clip length in; every seeded clip is 2 s.
  const expected = (second.x - (await clips(timeline).first().boundingBox())!.x) / (fitWidth / 2) * TICKS_PER_SECOND;
  expect(Math.abs((await playheadTime(timeline)) - expected)).toBeLessThanOrEqual(FRAME);
  const playhead = (await timeline.getByTestId('timeline-playhead').boundingBox())!;
  expect(Math.abs(playhead.x - second.x)).toBeLessThanOrEqual(2);
  // Drag to the third position and past the end: clamps to the film end.
  await page.mouse.move(second.x, ruler.y + 8);
  await page.mouse.down();
  await page.mouse.move(ruler.x + ruler.width - 4, ruler.y + 8, { steps: 4 });
  await page.mouse.up();
  expect(await playheadTime(timeline)).toBeGreaterThan(expected);
});

test('nothing overflows the Timeline section outside the scroll area; the page does not scroll sideways', async ({ page }) => {
  const timeline = await open(page);
  const out = await timeline.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const scroll = el.querySelector('[aria-label="Timeline tracks"]')!;
    const bad = [...el.querySelectorAll('*')].filter((c) => {
      if (scroll.contains(c)) return false;
      const b = c.getBoundingClientRect();
      return b.width > 0 && (b.left < r.left - 1 || b.right > r.right + 1);
    }).length;
    return { bad, hs: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(out.bad).toBe(0);
  expect(out.hs).toBeLessThanOrEqual(0);
  // Zoomed in, the scroll area scrolls and the section still holds.
  await timeline.getByRole('group', { name: 'Timeline tracks' }).focus();
  await page.keyboard.press('=');
  await page.keyboard.press('=');
  const after = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(after).toBeLessThanOrEqual(0);
  expect(await timeline.getByRole('group', { name: 'Timeline tracks' }).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});
