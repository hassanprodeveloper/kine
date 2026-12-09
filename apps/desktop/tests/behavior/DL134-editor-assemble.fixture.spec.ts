import { expect, test } from '@playwright/test';

// DL-134 (4), A-E1-3: the first open assembles the film once; an empty film shows the empty line.
test.use({ viewport: { width: 1440, height: 900 } });

test('editor-film: the Timeline reads the clip count and one editor.assemble was sent', async ({ page }) => {
  await page.goto('/?fixture=editor-film&source=live');
  const timeline = page.getByRole('region', { name: 'Video editor' }).getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByText(/^\d+ clips$/)).toBeVisible({ timeout: 15_000 });
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string }[] }).__kineFixtureCommands.filter((c) => c.type === 'editor.assemble').length);
  expect(sent).toBe(1);
});

test('editor-empty: the Timeline shows the empty line', async ({ page }) => {
  await page.goto('/?fixture=editor-empty&source=live');
  const timeline = page.getByRole('region', { name: 'Video editor' }).getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByText("The timeline fills with the film's clips")).toBeVisible({ timeout: 15_000 });
});
