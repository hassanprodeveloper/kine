import { expect, test, type Page } from '@playwright/test';

// DL-134 E5-T04b: "Import audio…" adds an audio clip at the playhead on a new row; one undo step; persists across Canvas.
test.use({ viewport: { width: 1440, height: 900 } });

const TPS = 120_000;
const imports = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Array<{ type: string; payload: unknown }> }).__kineFixtureCommands.filter((c) => c.type === 'media.import').map((c) => c.payload));

test('Import audio places "Tone" at 1 s on a new Audio 1 row, undoes, and persists across Canvas', async ({ page }) => {
  await page.goto('/?fixture=editor-film&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  const first = timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first();
  await expect(first).toBeVisible({ timeout: 15_000 });

  // Move the playhead to 1 s with a ruler click.
  const pxPerSec = (await first.boundingBox())!.width / (Number(await first.getAttribute('data-duration')) / TPS);
  const ruler = (await timeline.getByTestId('timeline-ruler').boundingBox())!;
  const box = (await first.boundingBox())!;
  await page.mouse.click(box.x + pxPerSec, ruler.y + ruler.height / 2);
  const head = Number(await timeline.getByTestId('timeline-playhead').getAttribute('data-time'));
  expect(Math.abs(head - TPS)).toBeLessThanOrEqual(TPS / 24);

  await editor.getByRole('button', { name: 'Import audio…' }).click();
  const clip = timeline.getByRole('button', { name: 'Tone' });
  await expect(clip).toBeVisible();
  await expect(clip).toHaveAttribute('aria-pressed', 'true');
  await expect(timeline.getByRole('button', { name: 'Hide Audio 1' })).toBeVisible();
  const start = Number(await clip.getAttribute('data-start'));
  expect(Math.abs(start - TPS)).toBeLessThanOrEqual(TPS / 24);
  expect((await imports(page)).at(-1)).toMatchObject({ kind: 'audio', role: 'reference', target: { editor: true } });

  await clip.focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(timeline.getByRole('button', { name: 'Tone' })).toHaveCount(0);
  await expect(timeline.getByRole('button', { name: 'Hide Audio 1' })).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(timeline.getByRole('button', { name: 'Tone' })).toBeVisible();

  await editor.getByRole('radio', { name: 'Canvas' }).click({ force: true });
  await page.getByRole('radio', { name: 'Editor' }).click({ force: true });
  await expect(timeline.getByRole('button', { name: 'Tone' })).toBeVisible({ timeout: 15_000 });
});
