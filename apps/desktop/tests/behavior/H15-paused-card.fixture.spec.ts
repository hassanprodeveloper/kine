import { expect, test } from '@playwright/test';
import { card } from './home-a';
import { openHomeLive } from './home-a-live';

test('H15 live-seeded paused card reads as a pause, not an error', async ({ page }) => {
  await openHomeLive(page);
  const paused = card(page, 'paused');
  await expect(paused.locator('.k-badge--warning')).toHaveText('Paused');
  await expect(paused.locator('.k-gen__prompt')).toHaveText('Offline. Resumes when you reconnect.');
  await expect(paused.locator('.k-gen__error')).toHaveCount(0);
  await expect(paused.getByRole('button', { name: 'Retry' })).toHaveCount(0);
});
