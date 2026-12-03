import { expect, test } from '@playwright/test';

// DL-102 (1): Settings → Defaults lists None and only the usable video / image models; a change sends `settings.update`;
// the Generate sheet dialog opens on the default image model.
type Sent = { type: string; payload: unknown }[];

test('DL102 the default selects list only usable models and a change sends settings.update', async ({ page }) => {
  await page.addInitScript(() => {
    const m = (id: string, modality: string, name: string) => ({ id, provider: 'byteplus', displayName: name, modality });
    (window as unknown as { __kineS6Answers: unknown }).__kineS6Answers = {
      'catalog.models': {
        models: [m('v1', 'video', 'Video One'), m('v2', 'video', 'Video Off'), m('i1', 'image', 'Image One')],
        availability: [{ modelId: 'v1', available: true }, { modelId: 'v2', available: false }, { modelId: 'i1', available: true }],
        optionSpecs: {},
      },
    };
  });
  await page.goto('/?fixture=settings-page&source=live');
  const video = page.locator('#settings-default-video');
  await expect(video.locator('option')).toHaveText(['None', 'Video One']);
  await expect(page.locator('#settings-default-image').locator('option')).toHaveText(['None', 'Image One']);
  await video.selectOption('v1');
  await page.locator('#settings-default-image').selectOption('i1');
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
  const updates = sent.filter((c) => c.type === 'settings.update').map((c) => c.payload);
  expect(updates).toContainEqual({ patch: { defaults: { videoModel: 'v1' } } });
  expect(updates).toContainEqual({ patch: { defaults: { imageModel: 'i1' } } });
  await video.selectOption('');
  const after = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
  expect(after.filter((c) => c.type === 'settings.update').map((c) => c.payload)).toContainEqual({ patch: { defaults: { videoModel: null } } });
});

test('DL102 the Generate sheet dialog opens on the default image model', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __kineLiveSettings: unknown }).__kineLiveSettings = { defaults: { imageModel: 'nano-banana', videoModel: null } };
  });
  await page.goto('/?fixture=elements-sarah&source=live');
  await page.getByTestId('elements-node').getByTestId('element-card').filter({ hasText: 'Sarah' }).click();
  const panel = page.getByRole('complementary', { name: 'Element details' });
  await panel.getByTestId('variant-section').nth(0).getByRole('button', { name: 'Generate with AI' }).click();
  const dialog = page.getByRole('dialog', { name: 'Generate sheet · Sarah · Variant 1' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Model')).toHaveValue('nano-banana');
});
