import { expect, test } from '@playwright/test';
import { openHomeLive, sentCommands } from './home-a-live';

// U11-T03 (DL-130): one summary chip opens the model's settings panel, built from its option specs only.
test('U11 live: the summary chip shows the current values and the panel lists one section per option', async ({ page }) => {
  await openHomeLive(page);
  const chip = page.getByTestId('settings-chip');
  await expect(chip).toHaveText('16:9 | 10 s | 720p');
  await chip.click();
  const panel = page.getByRole('dialog', { name: 'Settings' });
  await expect(panel.getByRole('group')).toHaveCount(3);
  await expect(panel.getByRole('radio', { name: '16:9' })).toBeChecked();
  await expect(panel.getByRole('radio', { name: '10 s' })).toBeChecked();
  await expect(panel.getByRole('radio', { name: '720p' })).toBeChecked();
  await expect(panel.getByRole('radio')).toHaveCount(9);
});

test('U11 live: choosing in the panel updates the chip and what is sent; Audio stays a bar toggle', async ({ page }) => {
  await openHomeLive(page);
  await page.getByTestId('settings-chip').click();
  await page.getByRole('radio', { name: '1080p' }).click();
  await page.getByRole('radio', { name: '5 s', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-chip')).toHaveText('16:9 | 5 s | 1080p');
  await expect(page.locator('[data-option="audio"]')).toBeVisible();
  await page.getByRole('textbox', { name: 'Prompt' }).fill('x');
  await page.getByRole('button', { name: 'Generate video' }).click();
  await expect.poll(async () => (await sentCommands(page)).map((c) => c.type)).toContain('studio.generate');
  const sent = (await sentCommands(page)).find((c) => c.type === 'studio.generate')!;
  expect(sent.payload).toMatchObject({ options: { duration: 5, resolution: '1080p', audio: true } });
});

test('U11 live: Escape closes the panel and returns focus to the chip', async ({ page }) => {
  await openHomeLive(page);
  const chip = page.getByTestId('settings-chip');
  await chip.click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0);
  await expect(chip).toBeFocused();
});
