import { expect, test } from '@playwright/test';
import { openHomeLive, sentCommands } from './home-a-live';

// H7 on the live Home: send issues studio.generate with the chosen model, options and Refine; the prompt stays.
// (The fixture twin is H7-send-keeps-prompt.fixture.spec.ts; the card-first order is the engine's, checked in core.)
test('H7 live: send sends studio.generate and the prompt stays', async ({ page }) => {
  await openHomeLive(page);
  const prompt = page.getByRole('textbox', { name: 'Prompt' });
  const send = page.getByRole('button', { name: 'Generate video' });
  await expect(send).toBeDisabled();
  await prompt.fill('A paper boat in the rain');
  await page.getByRole('button', { name: 'Refine prompt with Claude' }).click();
  await send.click();
  await expect.poll(async () => (await sentCommands(page)).map((c) => c.type)).toContain('studio.generate');
  const sent = (await sentCommands(page)).find((c) => c.type === 'studio.generate')!;
  expect(sent.payload).toMatchObject({
    modality: 'video',
    modelId: 'seedance-2.5',
    prompt: 'A paper boat in the rain',
    refine: true,
    options: { aspect: '16:9', duration: 10, resolution: '720p', audio: true },
  });
  await expect(prompt).toHaveValue('A paper boat in the rain');
});

test('H7 live: option chips change what is sent', async ({ page }) => {
  await openHomeLive(page);
  await page.locator('[data-option="audio"]').click();
  await page.getByTestId('settings-chip').click();
  await page.getByRole('radio', { name: '9:16' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('textbox', { name: 'Prompt' }).fill('x');
  await page.getByRole('button', { name: 'Generate video' }).click();
  await expect.poll(async () => (await sentCommands(page)).map((c) => c.type)).toContain('studio.generate');
  const sent = (await sentCommands(page)).find((c) => c.type === 'studio.generate')!;
  expect(sent.payload).toMatchObject({ options: { aspect: '9:16', audio: false } });
});
