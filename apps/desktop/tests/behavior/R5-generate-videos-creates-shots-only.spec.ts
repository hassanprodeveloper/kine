import { expect, test } from '@playwright/test';

// R5 on the live-seeded scene-approved (S2-T14): Generate videos creates the Shots node only. The stub engine records every
// command: the press sends exactly one `scene.generateVideos` for the selected scene and nothing that generates a video.
// (The core command's "no attempt" is a core test.)
test.use({ viewport: { width: 1440, height: 1640 } });

const commands = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string; payload: unknown }[] }).__kineFixtureCommands).then((all) => all.filter((c) => c.type !== 'shot.preflight'));

test('R5 live-seeded: Generate videos sends scene.generateVideos only', async ({ page }) => {
  await page.goto('/?fixture=scene-approved&source=live');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  await panel.getByRole('button', { name: 'Generate videos' }).click();
  const sent = await commands(page);
  expect(sent.map((c) => c.type)).toEqual(['scene.generateVideos']);
  expect(Object.keys(sent[0]!.payload as object)).toEqual(['sceneId']);
});
