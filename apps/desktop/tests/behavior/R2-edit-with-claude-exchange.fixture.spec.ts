import { expect, test, type Page } from '@playwright/test';

// R2 on the live-seeded scene-review (S4-T06, A-34): the stored exchange (request, reply, changed-field chips, Undo) and the
// store-held draft come from the seed; Send sends one scene.editWithClaude with the draft and Undo one scene.undoEdit. The stub
// port records commands and sends no frames, so the engine's own edit and undo are covered by the core tests (S4-T05).
test.use({ viewport: { width: 1440, height: 1640 } });

type Sent = { type: string; payload: Record<string, string> }[];
const sent = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands).then((c) => c.filter((x) => x.type !== 'shot.preflight')); // read-only preflight each shot card runs on mount (V17-T16)

test('R2 live-seeded: the exchange, its chips, Undo and the draft are shown', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  const edit = page.getByRole('complementary', { name: 'Scene details' }).locator('[data-scene="edit"]');
  await expect(edit.getByText('Edit with Claude', { exact: true })).toBeVisible();
  await expect(edit.locator('[data-scene="request"]')).toHaveText('Move the engine failure to the start and make it rain.');
  const reply = edit.locator('[data-scene="reply"]');
  await expect(reply).toContainText('Updated the scene. The engine fails in the first line and the weather is rain.');
  await expect(reply.locator('[data-scene="chip"]')).toHaveText(['Scene text', 'Weather: rain']);
  await expect(reply.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await expect(edit.getByRole('textbox')).toHaveValue('Give Mara a line about the radio.');
  await expect(edit).toContainText('Claude can edit the text, characters, looks and location of this scene only.');
});

test('R2 live-seeded: Send sends the draft once and Undo sends the exchange id', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  const edit = page.getByRole('complementary', { name: 'Scene details' }).locator('[data-scene="edit"]');
  const box = edit.getByRole('textbox');
  await box.fill('Make it rain harder.');
  await edit.getByRole('button', { name: 'Send' }).click();
  await expect(box).toHaveValue('');
  const first = await sent(page);
  expect(first.map((c) => c.type)).toEqual(['scene.editWithClaude']);
  expect(first[0]!.payload.request).toBe('Make it rain harder.');

  await edit.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await sent(page)).map((c) => c.type)).toEqual(['scene.editWithClaude', 'scene.undoEdit']);
  expect((await sent(page))[1]!.payload.sceneId).toBe(first[0]!.payload.sceneId);
});

test('R2 live-seeded: an empty draft sends nothing', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  const edit = page.getByRole('complementary', { name: 'Scene details' }).locator('[data-scene="edit"]');
  await edit.getByRole('textbox').fill('   ');
  await edit.getByRole('button', { name: 'Send' }).click();
  expect(await sent(page)).toEqual([]);
});
