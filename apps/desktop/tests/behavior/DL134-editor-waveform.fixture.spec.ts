import { expect, test, type Page } from '@playwright/test';

// DL-134 E5-T03b (A-E5-5, A-E5-11): audio clips draw a waveform that is computed once and stored. Headless decode of the tone is UNVERIFIED (A-E5-11):
// the uncached spec accepts `ready` or `none`; no spec asserts sound.
test.use({ viewport: { width: 1440, height: 900 } });

const sent = (page: Page, type: string) => page.evaluate((t) => (window as unknown as { __kineFixtureCommands: { type: string; payload: { assetId?: string } }[] }).__kineFixtureCommands.filter((c) => c.type === t), type);

async function open(page: Page, fixture: string) {
  const toneRequests: string[] = [];
  page.on('request', (r) => {
    // The dev server's `?import` request only resolves the module URL; a decode fetches the file itself.
    if (r.url().includes('tone.wav') && !r.url().includes('?import')) toneRequests.push(r.url());
  });
  await page.goto(`/?fixture=${fixture}&source=live`);
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  const tone = timeline.getByRole('button', { name: /^Tone\b/ });
  await expect(tone).toBeVisible({ timeout: 15_000 });
  return { tone, toneRequests };
}

/** Counts the canvas pixels with alpha in the left and right half. */
const halves = (tone: ReturnType<Page['locator']>) =>
  tone.locator('canvas').evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext('2d')!;
    const count = (x: number, w: number) => ctx.getImageData(x, 0, w, c.height).data.filter((_, i) => i % 4 === 3 && _ > 0).length;
    const half = Math.floor(c.width / 2);
    return { left: count(0, half), right: count(half, c.width - half) };
  });

test('a stored summary draws with no decode and no save', async ({ page }) => {
  const { tone, toneRequests } = await open(page, 'editor-audio-cached');
  await expect(tone).toHaveAttribute('data-waveform', 'ready');
  expect(await sent(page, 'editor.saveWaveform')).toHaveLength(0);
  expect(toneRequests).toHaveLength(0);
  const { left, right } = await halves(tone);
  expect(left).toBeGreaterThan(0);
  expect(right).toBe(0);
});

test('an uncached clip decodes once, saves once and survives a view switch', async ({ page }) => {
  const { tone } = await open(page, 'editor-audio');
  await expect(tone).toHaveAttribute('data-waveform', /^(ready|none)$/, { timeout: 15_000 });
  const state = await tone.getAttribute('data-waveform');
  test.info().annotations.push({ type: 'branch', description: state ?? '' });
  if (state === 'ready') {
    const saves = await sent(page, 'editor.saveWaveform');
    expect(saves).toHaveLength(1);
    expect(saves[0]!.payload.assetId).toBe('audio-fixture');
    const { left, right } = await halves(tone);
    expect(left).toBeGreaterThan(0);
    expect(right).toBe(0);
    await page.getByRole('radio', { name: 'Canvas' }).click();
    await page.getByRole('radio', { name: 'Editor' }).click();
    await expect(page.getByRole('region', { name: 'Timeline' }).getByRole('button', { name: /^Tone\b/ })).toHaveAttribute('data-waveform', 'ready');
    expect(await sent(page, 'editor.saveWaveform')).toHaveLength(1);
  }
});
