import { expect, test, type Page } from '@playwright/test';

// DL-134 (2), (4): the read-only Media and Properties panels share one selection with the Timeline.
test.use({ viewport: { width: 1440, height: 900 } });

async function open(page: Page) {
  await page.goto('/?fixture=editor-film&source=live');
  const region = page.getByRole('region', { name: 'Video editor' });
  const timeline = region.getByRole('region', { name: 'Timeline' });
  const clips = timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ });
  await expect(clips.first()).toBeVisible({ timeout: 15_000 });
  const media = region.getByRole('region', { name: 'Media' });
  const props = region.getByRole('region', { name: 'Properties' });
  const rows = media.getByRole('grid', { name: 'Film clips' }).getByRole('row', { name: /^S\d{3}_SH\d{2}_T\d{2}, / });
  return { region, timeline, clips, media, props, rows };
}

const nameOf = (label: string | null) => label!.split(', ')[0]!;

test('a timeline press selects the media row and fills Properties', async ({ page }) => {
  const { clips, props, rows, region } = await open(page);
  const second = clips.nth(1);
  const name = nameOf(await second.getAttribute('aria-label'));
  await second.click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.filter({ hasText: name })).toHaveAttribute('aria-selected', 'true');
  await expect(props.getByRole('heading', { name })).toBeVisible();
  await expect(props.getByText('Start', { exact: true })).toBeVisible();
  // Selecting does not move the playhead.
  await expect(region.getByLabel('Timecode')).toHaveText(/^00:00:00:00 /);
});

test('a media row press selects the timeline clip and seeks to its start', async ({ page }) => {
  const { clips, rows, region } = await open(page);
  await rows.nth(1).click();
  await expect(clips.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(region.getByLabel('Timecode')).not.toHaveText(/^00:00:00:00 /);
  await rows.first().click();
  await expect(clips.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(region.getByLabel('Timecode')).toHaveText(/^00:00:00:00 /);
});

test('Escape clears both and Properties shows the quiet line', async ({ page }) => {
  const { clips, rows, props } = await open(page);
  await rows.nth(1).click();
  await expect(clips.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(clips.nth(1)).toHaveAttribute('aria-pressed', 'false');
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'false');
  await expect(props.getByText('Select a clip to see its properties')).toBeVisible();
});

test('keyboard: Tab into Film clips, arrow down, Space selects', async ({ page }) => {
  const { clips, rows, media } = await open(page);
  const list = media.getByRole('grid', { name: 'Film clips' });
  await rows.first().focus();
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(clips.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(list).toBeVisible();
});

test('nothing in Media or Properties overflows its section', async ({ page }) => {
  const { clips, region } = await open(page);
  await clips.nth(1).click();
  for (const name of ['Media', 'Properties']) {
    const bad = await region.getByRole('region', { name }).evaluate((sec) => {
      const box = sec.getBoundingClientRect();
      return [...sec.querySelectorAll('*')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1);
      }).map((el) => el.className);
    });
    expect(bad, name).toEqual([]);
  }
});
