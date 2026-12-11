import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-134 E5-T04a (A-E5-6, A-E5-7): the Speed field in Properties changes a clip's rate and duration in one undoable command.
test.use({ viewport: { width: 1440, height: 900 } });

const MOD = 'ControlOrMeta';
const TPS = 120_000;
type El = { name: string; startTime: number; duration: number; trimStart: number; retime?: { rate: number; maintainPitch?: boolean } };
type Save = { type: string; payload: { project: { tracks: { main: { elements: El[] }; audio: { elements: El[] }[] } } } };
const saves = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Save[] }).__kineFixtureCommands.filter((c) => c.type === 'editor.save'));
const num = async (l: Locator, a: string) => Number(await l.getAttribute(a));

test('keep pitch: enabled only off speed 1, saves maintainPitch, undoable (E5-T04c)', async ({ page }) => {
  await page.goto('/?fixture=editor-audio&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  const props = editor.getByRole('region', { name: 'Properties' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  await timeline.getByRole('button', { name: /^Tone\b/ }).click();
  const keep = props.getByRole('switch', { name: 'Keep pitch' });
  await expect(keep).toBeDisabled();
  const speed = props.getByRole('textbox', { name: 'Speed' });
  await speed.fill('2');
  await speed.press('Enter');
  await expect(keep).toBeEnabled();
  const toneSaved = async () => (await saves(page)).at(-1)!.payload.project.tracks.audio[0]!.elements.find((e) => e.name === 'Tone')!;
  await keep.click({ force: true });
  await expect(props.getByText('Pitch kept')).toBeVisible();
  await expect.poll(async () => (await toneSaved()).retime).toEqual({ rate: 2, maintainPitch: true });
  await timeline.getByRole('group', { name: 'Timeline tracks' }).focus();
  await page.keyboard.press(`${MOD}+z`);
  await expect.poll(async () => (await toneSaved()).retime).toEqual({ rate: 2 });
  await expect(keep).not.toBeChecked();
  await speed.fill('1');
  await speed.press('Enter');
  await expect(keep).toBeDisabled();
});

test('speed: duration follows, no room, ripple, undo, split keeps source', async ({ page }) => {
  await page.goto('/?fixture=editor-audio&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  const props = editor.getByRole('region', { name: 'Properties' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });

  // "Tone" at 2×: the Duration row reads 00:00:01:00 and the clip is half as wide; one save carries retime.
  const tone = timeline.getByRole('button', { name: /^Tone\b/ });
  await tone.click();
  const wide = (await tone.boundingBox())!.width;
  const before = (await saves(page)).length;
  const speed = props.getByRole('textbox', { name: 'Speed' });
  await expect(props.getByText('Pitch follows speed')).toBeVisible();
  await speed.fill('2');
  await speed.press('Enter');
  await expect(props.getByText('00:00:01:00', { exact: true }).first()).toBeVisible();
  await expect.poll(async () => (await tone.boundingBox())!.width).toBeLessThan(wide * 0.6);
  await expect.poll(async () => (await saves(page)).length).toBe(before + 1);
  const toneSaved = async () => (await saves(page)).at(-1)!.payload.project.tracks.audio[0]!.elements.find((e) => e.name === 'Tone')!;
  expect(await toneSaved()).toMatchObject({ duration: TPS, retime: { rate: 2 } });

  // Split at the middle of the 2× clip: the two source ins differ by 1 s.
  const ruler = (await timeline.getByTestId('timeline-ruler').boundingBox())!;
  const box = (await tone.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, ruler.y + ruler.height / 2);
  await timeline.getByRole('group', { name: 'Timeline tracks' }).focus();
  await page.keyboard.press('s');
  await expect(timeline.getByRole('button', { name: /^Tone\b/ })).toHaveCount(2);
  await expect.poll(async () => (await saves(page)).at(-1)!.payload.project.tracks.audio[0]!.elements.length).toBe(2);
  const parts = (await saves(page)).at(-1)!.payload.project.tracks.audio[0]!.elements;
  expect(parts[1]!.trimStart - parts[0]!.trimStart).toBe(TPS);
  await page.keyboard.press(`${MOD}+z`);
  await expect(timeline.getByRole('button', { name: /^Tone\b/ })).toHaveCount(1);

  // ⌘Z undoes the speed change.
  await page.keyboard.press(`${MOD}+z`);
  await expect.poll(async () => (await tone.boundingBox())!.width).toBeGreaterThan(wide * 0.9);
  await expect(speed).toHaveValue(/^1[.,]00/);

  // Slower on a main clip with a clip after it: no room, nothing saved; with Ripple on it commits and the next clip moves right.
  const mains = timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ });
  const first = mains.nth(0);
  const second = mains.nth(1);
  await first.click();
  const s0 = await num(second, 'data-start');
  const d0 = await num(first, 'data-duration');
  const n = (await saves(page)).length;
  await speed.fill('0.5');
  await speed.press('Enter');
  await expect(props.getByText('Not enough room on the track')).toBeVisible();
  expect((await saves(page)).length).toBe(n);
  expect(await num(first, 'data-duration')).toBe(d0);

  await timeline.getByRole('button', { name: 'Ripple' }).click();
  await first.click();
  await speed.fill('0.5');
  await speed.press('Enter');
  await expect.poll(() => num(first, 'data-duration')).toBe(2 * d0);
  await expect.poll(() => num(second, 'data-start')).toBe(s0 + d0);
  await timeline.getByRole('group', { name: 'Timeline tracks' }).focus(); // ⌘Z in the field would undo its text
  await page.keyboard.press(`${MOD}+z`);
  await expect.poll(() => num(second, 'data-start')).toBe(s0);
  await expect.poll(() => num(first, 'data-duration')).toBe(d0);
});
