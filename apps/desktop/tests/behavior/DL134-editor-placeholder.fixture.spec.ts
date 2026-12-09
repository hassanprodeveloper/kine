import { expect, test } from '@playwright/test';

// DL-134 (4), E2-T02: a "generating" slot between two clips, selectable, as wide as its duration at fit zoom.
test.use({ viewport: { width: 1440, height: 900 } });

test('the slot sits between the clips of shots 1 and 3, selects, and keeps the timeline length', async ({ page }) => {
  await page.goto('/?fixture=editor-generating&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  const slot = timeline.getByRole('button', { name: /^S001_SH02, Generating…, S01 · .+/ });
  await expect(slot).toBeVisible({ timeout: 15_000 });
  const clips = timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ });
  const first = (await clips.nth(0).boundingBox())!;
  const third = (await clips.nth(1).boundingBox())!;
  const mid = (await slot.boundingBox())!;
  expect(await clips.nth(0).getAttribute('aria-label')).toMatch(/^S001_SH01_/);
  expect(await clips.nth(1).getAttribute('aria-label')).toMatch(/^S001_SH03_/);
  expect(Math.abs(first.x + first.width - mid.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(mid.x + mid.width - third.x)).toBeLessThanOrEqual(1);
  const pxPerSec = first.width / 2; // a seeded clip is 2.000 s

  await slot.click();
  await expect(slot).toHaveAttribute('aria-pressed', 'true');
  const props = editor.getByRole('region', { name: 'Properties' });
  await expect(props.getByText('Status', { exact: true })).toBeVisible();
  await expect(props.getByText('Generating…', { exact: true })).toBeVisible();

  // The slot is as wide as its Duration at fit zoom; the timecode end is the sum of every block.
  const sec = (tc: string) => {
    const [h, m, sc, f] = tc.split(':').map(Number) as [number, number, number, number];
    return h * 3600 + m * 60 + sc + f / 24;
  };
  const duration = sec((await props.getByText('Duration', { exact: true }).locator('xpath=ancestor::div[1]').locator('dd').textContent())!);
  expect(Math.abs(mid.width / pxPerSec - duration)).toBeLessThan(0.1);
  const widths = await timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}/ }).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
  const end = sec(((await page.getByLabel('Timecode').textContent())!.split(' / ')[1])!);
  expect(Math.abs(widths.reduce((x, y) => x + y, 0) / pxPerSec - end)).toBeLessThan(0.15);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
