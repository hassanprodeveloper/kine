import { expect, test, type Locator, type Page } from '@playwright/test';

// DL-134 E3-T05: the editor keymap and the four context menus, by keyboard after the first focus.
test.use({ viewport: { width: 1440, height: 900 } });

const MOD = 'ControlOrMeta';

async function open(page: Page) {
  await page.goto('/?fixture=editor-film&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  return { editor, timeline };
}
const clipsOf = (t: Locator) => t.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ });
const sent = (page: Page, type: string) => page.evaluate((ty) => (window as unknown as { __kineFixtureCommands: Array<{ type: string }> }).__kineFixtureCommands.filter((c) => c.type === ty).length, type);

test('keyboard: select, split, undo, then the clip menu, delete and restore', async ({ page }) => {
  const { timeline } = await open(page);
  const clips = clipsOf(timeline);
  const count = await clips.count();
  const second = timeline.getByRole('button', { name: (await clips.nth(1).getAttribute('aria-label'))!, exact: true });
  const name = (await second.getAttribute('aria-label'))!;

  // Tab to clip 2 (first focus puts the keyboard in the timeline; the rest is keys).
  await timeline.getByRole('group', { name: 'Timeline tracks' }).focus();
  for (let i = 0; i < 40 && (await second.evaluate((el) => document.activeElement !== el)); i++) await page.keyboard.press('Tab');
  await expect(second).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  // The playhead sits inside the clip, then S splits it and ⌘Z undoes.
  const start = Number(await second.getAttribute('data-start'));
  const dur = Number(await second.getAttribute('data-duration'));
  expect(dur).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Next frame' }).focus().catch(() => undefined);
  await second.focus();
  await page.keyboard.press('Home');
  const ticksPerSecond = 120_000;
  const frames = Math.floor((start + dur / 2) / (ticksPerSecond / 24));
  for (let i = 0; i < Math.min(frames, 400); i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('s');
  await expect(clips).toHaveCount(count + 1);
  await page.keyboard.press(`${MOD}+z`);
  await expect(clips).toHaveCount(count);

  // Shift+F10 on clip 2: "Clip menu" with its items in order, each showing its caps.
  await second.focus();
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu', { name: 'Clip menu' });
  await expect(menu).toBeVisible();
  const items = menu.getByRole('menuitem');
  const labels = ['Split at playhead', 'Split and remove left', 'Split and remove right', 'Delete', 'Extract audio', 'Select all', 'Toggle marker at playhead'];
  await expect(items).toHaveCount(labels.length);
  for (const [i, l] of labels.entries()) {
    await expect(items.nth(i)).toContainText(l);
    if (l !== 'Extract audio') expect(((await items.nth(i).locator('kbd').textContent()) ?? '').length).toBeGreaterThan(0); // E5-T02c: Extract audio has no key
  }
  await menu.getByRole('menuitem', { name: /^Delete/ }).click();
  await expect(timeline.getByRole('button', { name, exact: true })).toHaveCount(0);
  await page.keyboard.press(`${MOD}+z`);
  await expect(timeline.getByRole('button', { name, exact: true })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('right-click: clip, track header, empty lane and marker menus; no native menu', async ({ page }) => {
  const { editor, timeline } = await open(page);
  const clips = clipsOf(timeline);
  const third = timeline.getByRole('button', { name: (await clips.nth(2).getAttribute('aria-label'))!, exact: true });

  const prevented = await page.evaluate(() => {
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 600, clientY: 700 });
    (document.querySelector('[aria-label="Timeline tracks"]') as HTMLElement).dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(prevented).toBe(true);
  await page.keyboard.press('Escape');

  await third.click({ button: 'right' });
  await expect(third).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('menu', { name: 'Clip menu' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(third).toBeFocused();

  // Track header → Add overlay track.
  await timeline.locator('[data-track-id]').first().click({ button: 'right' });
  const track = page.getByRole('menu', { name: 'Track menu' });
  await expect(track).toBeVisible();
  await expect(track.getByRole('menuitem')).toHaveText([/^Mute/, /^Hide/, /^Add overlay track/, /^Add audio track/]);
  await track.getByRole('menuitem', { name: 'Add overlay track' }).click();
  await expect(timeline.getByText('Overlay 1', { exact: true })).toBeVisible();

  // Empty lane → Timeline menu; Snapping is checked; choosing it turns the header toggle off.
  const lane = timeline.locator('[data-track-row]').last();
  const lb = (await lane.boundingBox())!;
  await page.mouse.click(lb.x + lb.width - 12, lb.y + lb.height / 2, { button: 'right' });
  const tl = page.getByRole('menu', { name: 'Timeline menu' });
  await expect(tl).toBeVisible();
  await expect(tl.getByRole('menuitemcheckbox', { name: /^Snapping/ })).toHaveAttribute('aria-checked', 'true');
  await tl.getByRole('menuitemcheckbox', { name: /^Snapping/ }).click();
  await expect(timeline.getByRole('button', { name: 'Snapping' })).toHaveAttribute('aria-pressed', 'false');

  // M then right-click the marker → Remove marker.
  await timeline.getByRole('group', { name: 'Timeline tracks' }).focus();
  await page.keyboard.press('m');
  const marker = timeline.getByRole('button', { name: /^Marker 1,/ });
  await expect(marker).toBeVisible();
  await marker.click({ button: 'right' });
  const mm = page.getByRole('menu', { name: 'Marker menu' });
  await expect(mm.getByRole('menuitem')).toHaveText([/^Go to marker/, /^Remove marker/]);
  await mm.getByRole('menuitem', { name: 'Remove marker' }).click();
  await expect(timeline.getByRole('button', { name: /^Marker 1,/ })).toHaveCount(0);
  await expect(editor).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('typing s, q and w in a text field splits nothing', async ({ page }) => {
  const { timeline } = await open(page);
  // The editor has no text field until E6 (Properties); mount one inside the region so the keys meet a real input.
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.setAttribute('aria-label', 'Probe field');
    document.querySelector('[data-testid="editor-screen"]')!.appendChild(input);
  });
  const field = page.getByRole('textbox', { name: 'Probe field' });
  const before = await sent(page, 'editor.save');
  await clipsOf(timeline).first().click();
  await field.focus();
  await page.keyboard.type('sqw');
  expect(await sent(page, 'editor.save')).toBe(before);
});
