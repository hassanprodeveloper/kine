import { expect, test, type Page } from '@playwright/test';
import { pickOption } from './helpers/kit';

// The sidebar is also a listbox, so open by trigger and take the listbox named after the field.
async function openSelect(page: Page, label: string) {
  await page.getByRole('button', { name: new RegExp(label) }).click();
  const box = page.getByRole('listbox', { name: label });
  await expect(box).toBeVisible();
  return box;
}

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
  const vbox = await openSelect(page, 'Default video model');
  await expect(vbox.getByRole('option')).toHaveText(['None', 'Video One']);
  await pickOption(vbox, 'Video One');
  const ibox = await openSelect(page, 'Default image model');
  await expect(ibox.getByRole('option')).toHaveText(['None', 'Image One']);
  await pickOption(ibox, 'Image One');
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
  const updates = sent.filter((c) => c.type === 'settings.update').map((c) => c.payload);
  expect(updates).toContainEqual({ patch: { defaults: { videoModel: 'v1' } } });
  expect(updates).toContainEqual({ patch: { defaults: { imageModel: 'i1' } } });
});

test('DL102 choosing None sends a null default', async ({ page }) => {
  await page.addInitScript(() => {
    const settings = {
      'llm.default': 'claude-cli', 'llm.claude-cli': { path: '', model: '', effort: '', inheritUserConfig: false, configDir: '' }, 'llm.status': null, 'llm.usageLimits': null,
      defaults: { imageModel: null, videoModel: 'v1', aspect: null, resolution: null, duration: null, draft: false },
      'onboarding.completedAt': 1_700_000_000_000, 'dev.flags': {}, 'ui.outlineCollapsed': false, 'ui.openTabs': [], lastExportDir: null, 'ui.rightPanelCollapsed': false,
      'models.disabled': [], 'skills.disabled': [], 'skills.added': {}, 'skills.selection.studio.refinePrompt': [], 'tracker.latencyEwma': {},
      'provider.byteplus.assetProjectName': 'default', 'provider.byteplus.assetTier': 'entry', 'llm.concurrency': 2, 'updates.check': true, 'updates.channel': 'latest',
    };
    (window as unknown as { __kineS6Answers: unknown }).__kineS6Answers = {
      'app.snapshot': { settings, providers: [], llm: { backend: 'claude-cli', installed: true, version: null, compatibility: 'ok', auth: 'signed_in' }, connectivity: null, lastSeq: 0 },
      'catalog.models': { models: [{ id: 'v1', provider: 'byteplus', displayName: 'Video One', modality: 'video' }], availability: [{ modelId: 'v1', available: true }], optionSpecs: {} },
    };
  });
  await page.goto('/?fixture=settings-page&source=live');
  await pickOption(await openSelect(page, 'Default video model'), 'None');
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
  expect(sent.filter((c) => c.type === 'settings.update').map((c) => c.payload)).toContainEqual({ patch: { defaults: { videoModel: null } } });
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
  await expect(dialog.getByRole('button', { name: /Model/ })).toContainText('Nano Banana');
});
