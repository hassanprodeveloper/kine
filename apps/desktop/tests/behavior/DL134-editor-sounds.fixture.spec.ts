import { expect, test, type Page } from '@playwright/test';

// DL-134 E5-T05b (A-E5-10): the Sounds tab: key form, search, preview, add with credit.
test.use({ viewport: { width: 1440, height: 900 } });

const MOD = 'ControlOrMeta';
const KEY = 'fs-secret-key-0123';
type Cmd = { type: string; payload: unknown };
type El = { name: string; credit?: { soundId: number } };
type Save = { type: string; payload: { project: { tracks: { audio: { name: string; elements: El[] }[] } } } };
const commands = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands.map((c) => ({ type: c.type, payload: c.payload })));

async function open(page: Page, fixture: string) {
  await page.goto(`/?fixture=${fixture}&source=live`);
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  const media = editor.getByRole('region', { name: 'Media' });
  await editor.getByRole('tab', { name: 'Sounds' }).click();
  return { editor, timeline, media, props: editor.getByRole('region', { name: 'Properties' }) };
}

test('no key: explains, saves the key to the vault and never echoes it', async ({ page }) => {
  const { editor } = await open(page, 'editor-film');
  await expect(editor.getByText('Add your own Freesound API key to search CC0 and CC-BY sounds.')).toBeVisible();
  await expect(editor.getByRole('button', { name: 'How to get a key' })).toBeVisible();
  const field = editor.getByLabel('Freesound API key');
  await field.fill(KEY);
  await editor.getByRole('button', { name: 'Save key' }).click();
  await expect(editor.getByRole('searchbox', { name: 'Search sounds' })).toBeVisible();
  const all = await commands(page);
  const save = all.filter((c) => c.type === 'provider.saveKey');
  expect(save).toHaveLength(1);
  expect((save[0]!.payload as { provider: string }).provider).toBe('freesound');
  expect(all.filter((c) => c.type !== 'provider.saveKey' && JSON.stringify(c.payload).includes(KEY))).toEqual([]);
  expect(all.some((c) => c.type === 'editor.save')).toBe(false);
  expect(await page.locator('body').innerText()).not.toContain(KEY);
  expect(await page.locator('input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).not.toContain(KEY);
});

test('search, paging, add with credit, preview, undo', async ({ page }) => {
  const { editor, timeline, props } = await open(page, 'editor-sounds');
  const search = editor.getByRole('searchbox', { name: 'Search sounds' });
  await search.fill('rain');
  await search.press('Enter');
  const grid = editor.getByRole('grid', { name: 'Sounds' });
  await expect(grid.getByRole('row')).toHaveCount(3);
  for (const row of await grid.getByRole('row').all()) await expect(row).toHaveText(/CC0|CC BY/);
  await editor.getByRole('button', { name: 'Load more' }).click();
  await expect(grid.getByRole('row')).toHaveCount(4);
  await expect(editor.getByRole('button', { name: 'Load more' })).toHaveCount(0);

  await editor.getByRole('button', { name: 'Preview Door knock' }).click();
  await expect(editor.getByRole('button', { name: 'Stop Door knock' })).toBeVisible();
  await expect(page.locator('audio[src^="app-media://"]')).toHaveCount(1);

  await editor.getByRole('button', { name: 'Add Rain on roof' }).click();
  const clip = timeline.getByRole('button', { name: /^Rain on roof\b/ });
  await expect(clip).toBeVisible();
  await expect(props.getByText('Licence')).toBeVisible();
  await expect(props.getByText(/"Rain on roof" by soundsmith/)).toBeVisible();
  await expect(props.getByRole('button', { name: 'Open on Freesound' })).toBeVisible();
  await expect
    .poll(async () => {
      const saves = (await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Save[] }).__kineFixtureCommands.filter((c) => c.type === 'editor.save'))) as Save[];
      const track = saves.at(-1)?.payload.project.tracks.audio.find((t) => t.name === 'Audio 1');
      return track?.elements.find((e) => e.name === 'Rain on roof')?.credit?.soundId;
    })
    .toBe(101);

  await timeline.getByRole('group', { name: 'Timeline tracks' }).focus();
  await page.keyboard.press(`${MOD}+z`);
  await expect(clip).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
