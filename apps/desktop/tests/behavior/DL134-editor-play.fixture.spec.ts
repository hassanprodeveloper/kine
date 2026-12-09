import { expect, test, type Page } from '@playwright/test';

// DL-134 (2): the Preview plays the assembled timeline on a canvas; the timecode, the playhead and data-frame-time follow the clock.
test.use({ viewport: { width: 1440, height: 900 } });

const FRAME = 5000;

async function open(page: Page) {
  await page.goto('/?fixture=editor-film&source=live');
  const region = page.getByRole('region', { name: 'Video editor' });
  const preview = region.getByRole('region', { name: 'Preview' });
  await expect(region.getByRole('region', { name: 'Timeline' }).getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  return preview;
}

const frameTime = (p: ReturnType<Page['getByRole']>) => p.getByRole('img', { name: 'Preview' }).getAttribute('data-frame-time').then(Number);
const seconds = (tc: string) => {
  const [h, m, s, f] = tc.split(' / ')[0]!.split(':').map(Number) as [number, number, number, number];
  return h * 3600 + m * 60 + s + f / 24;
};

test('the stage, the transport and the timecode', async ({ page }) => {
  const preview = await open(page);
  await expect(preview.getByRole('img', { name: 'Preview' })).toBeVisible();
  await expect(preview.getByRole('toolbar', { name: 'Playback' })).toBeVisible();
  await expect(preview.getByLabel('Timecode')).toHaveText(/^00:00:00:00 \/ \d{2}:\d{2}:\d{2}:\d{2}$/);
});

test('Play advances the timecode, crosses the first boundary without a stall, Pause stops it', async ({ page }) => {
  const preview = await open(page);
  const tc = preview.getByLabel('Timecode');
  const bar = preview.getByRole('toolbar', { name: 'Playback' });
  await preview.getByRole('button', { name: 'Play' }).click();
  await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect.poll(async () => seconds((await tc.textContent())!), { timeout: 2_500 }).toBeGreaterThan(1);
  await bar.getByRole('button', { name: 'Pause' }).click();
  const held = await tc.textContent();
  await page.waitForTimeout(400);
  expect(await tc.textContent()).toBe(held);

  // From 0, 46 frames forward, then Play across the boundary (frame 48 = 2.000 s).
  await preview.getByRole('heading', { name: 'Preview' }).click();
  await page.keyboard.press('Home');
  await expect(tc).toHaveText(/^00:00:00:00 /);
  for (let i = 0; i < 46; i++) await bar.getByRole('button', { name: 'Next frame' }).click();
  await expect(tc).toHaveText(/^00:00:01:22 /);
  await bar.getByRole('button', { name: 'Play' }).click();
  const a = seconds((await tc.textContent())!);
  await page.waitForTimeout(1_000);
  const b = seconds((await tc.textContent())!);
  expect(b).toBeGreaterThan(a + 0.5);
  expect(b).toBeGreaterThan(2);
  await bar.getByRole('button', { name: 'Pause' }).click();
});

test('Next frame x3, End, keys', async ({ page }) => {
  const preview = await open(page);
  const tc = preview.getByLabel('Timecode');
  const bar = preview.getByRole('toolbar', { name: 'Playback' });
  for (let i = 0; i < 3; i++) await bar.getByRole('button', { name: 'Next frame' }).click();
  await expect(tc).toHaveText(/^00:00:00:03 /);
  await expect.poll(() => frameTime(preview)).toBe(3 * FRAME);

  await preview.getByRole('heading', { name: 'Preview' }).click();
  await page.keyboard.press('ArrowRight');
  await expect(tc).toHaveText(/^00:00:00:04 /);
  await page.keyboard.press('ArrowLeft');
  await expect(tc).toHaveText(/^00:00:00:03 /);
  await page.keyboard.press('End');
  const full = (await tc.textContent())!.split(' / ');
  expect(full[0]).toBe(full[1]);
  await page.keyboard.press('Home');
  await expect(tc).toHaveText(/^00:00:00:00 /);
  await page.keyboard.press(' ');
  await expect(bar.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.keyboard.press(' ');
  await expect(bar.getByRole('button', { name: 'Play' })).toBeVisible();
});

test('playing keeps data-frame-time increasing', async ({ page }) => {
  const preview = await open(page);
  await preview.getByRole('button', { name: 'Play' }).click();
  const a = await frameTime(preview);
  await page.waitForTimeout(1_000);
  const b = await frameTime(preview);
  expect(b).toBeGreaterThan(a);
  await preview.getByRole('button', { name: 'Pause' }).click();
});
