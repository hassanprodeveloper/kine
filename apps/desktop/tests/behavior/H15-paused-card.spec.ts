import { expect, test } from '@playwright/test';
import { card, openHomeA } from './home-a';

// H15: offline is a pause, not an error. (Automatic resume needs the backend: blocked, D2.)
test('H15 paused card reads as a pause, not an error', async ({ page }) => {
  await openHomeA(page);
  const paused = card(page, 'paused');
  await expect(paused.getByTestId('gen-badge')).toHaveText('Paused');
  await expect(paused.getByTestId('gen-prompt')).toHaveText('Offline. Resumes when you reconnect.');
  await expect(paused).not.toHaveAttribute('data-state', 'failed');
  await expect(paused.getByTestId('gen-error')).toHaveCount(0);
  await expect(paused.getByRole('button', { name: 'Retry' })).toHaveCount(0);
});
