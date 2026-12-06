import { expect, test, type Page } from '@playwright/test';

// R3 on the live-seeded scene-review and scene-approve-confirm (S2-T11b): the panel's Approve opens the irreversible
// confirmation and sends nothing; Cancel sends nothing; Confirm sends one `scene.approve` for the selected scene. The dialog
// title shows the slugline for the name (U29). The stub port records every command and sends no frames, so the badge change
// after approval is covered by R4's scene-approved test and the core test of `scene.approve`.
test.use({ viewport: { width: 1440, height: 1640 } });

const TEXT =
  "Approving locks the scene text, characters, looks and location. You can't unapprove or edit the scene afterwards. Approving does not start any generation.";
const TITLE = 'Approve S05 · EXT. OPEN WATER - NIGHT?';

type Sent = { type: string; payload: { sceneId?: string } }[];
const sent = (page: Page): Promise<Sent> => page
    .evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands)
    // Read-only shot.preflight calls (V17-T16) are not commands the dialog sends.
    .then((all) => all.filter((c) => c.type !== 'shot.preflight'));
const approveSceneId = (page: Page): Promise<string | null> =>
  page.evaluate(() => (window as unknown as { __kineStore: { getState(): { ui: { approveSceneId: string | null } } } }).__kineStore.getState().ui.approveSceneId);

test('R3 live-seeded: Approve scene opens the confirmation and sends nothing; Cancel closes it and sends nothing', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  const dialog = page.getByRole('alertdialog', { name: TITLE });
  await expect(panel).toBeVisible();
  await expect(dialog).toHaveCount(0);

  await panel.getByRole('button', { name: 'Approve scene' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(TEXT, { exact: true })).toBeVisible();
  await expect(dialog).toContainText('Next: Generate videos opens the Shots node for this scene.');
  await expect(dialog.getByRole('button')).toHaveText(['Cancel', 'Approve scene']);
  expect(await approveSceneId(page)).not.toBeNull();
  expect(await sent(page)).toEqual([]);

  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await approveSceneId(page)).toBeNull();
  expect(await sent(page)).toEqual([]);
  await expect(panel.locator('.k-inspector__head .k-badge')).toHaveText('Not approved');
});

test('R3 live-seeded: Confirm sends one scene.approve for the selected scene and closes the confirmation', async ({ page }) => {
  await page.goto('/?fixture=scene-approve-confirm&source=live');
  const dialog = page.getByRole('alertdialog', { name: TITLE });
  await expect(dialog).toBeVisible();
  const id = await approveSceneId(page);
  expect(id).not.toBeNull();

  await dialog.getByRole('button', { name: 'Approve scene' }).click();
  await expect(dialog).toHaveCount(0);
  const commands = await sent(page);
  expect(commands).toHaveLength(1);
  expect(commands[0]).toMatchObject({ type: 'scene.approve', payload: { sceneId: id } });
  expect(await approveSceneId(page)).toBeNull();
});
