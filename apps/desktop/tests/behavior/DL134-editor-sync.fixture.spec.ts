import { expect, test } from '@playwright/test';

// DL-134 (4), E2-T03b: film events trigger one `editor.sync` per frame; the slot becomes a clip in place and the user's selection and playhead stay.
test.use({ viewport: { width: 1440, height: 900 } });

type Step = () => void;
const syncCount = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string }[] }).__kineFixtureCommands.filter((c) => c.type === 'editor.sync').length);

test('a step replaces the slot with a clip in place, keeping selection, playhead and length; one sync per step', async ({ page }) => {
  await page.goto('/?fixture=editor-sync&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  const tc = editor.getByLabel('Timecode');
  const slot = timeline.getByRole('button', { name: /^S001_SH02, Generating…/ });
  await expect(slot).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => syncCount(page)).toBe(1);

  const clips = timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ });
  const first = clips.first();
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  const box = (await first.boundingBox())!;
  const ruler = (await timeline.getByTestId('timeline-ruler').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, ruler.y + ruler.height / 2); // 1 s into a 2 s clip
  await expect(tc).toHaveText(/^00:00:01:00 \/ /);
  const end = (await tc.textContent())!.split(' / ')[1]!;
  const slotX = (await slot.boundingBox())!.x;

  await page.evaluate(() => (window as unknown as { __kineFixtureEditorStep: Step }).__kineFixtureEditorStep());
  const filled = timeline.getByRole('button', { name: /^S001_SH02_T01/ });
  await expect(filled).toBeVisible();
  await expect(slot).toHaveCount(0);
  expect(Math.abs((await filled.boundingBox())!.x - slotX)).toBeLessThanOrEqual(1);
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(tc).toHaveText(new RegExp(`^00:00:01:00 / ${end}$`));
  expect(await syncCount(page)).toBe(2);

  const second = timeline.getByRole('button', { name: /^S002_SH02, / });
  await expect(second).toBeVisible();
  await page.evaluate(() => (window as unknown as { __kineFixtureEditorStep: Step }).__kineFixtureEditorStep());
  await expect(timeline.getByRole('button', { name: /^S002_SH02_T01/ })).toBeVisible();
  await expect(second).toHaveCount(0);
  expect(await syncCount(page)).toBe(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
