import { expect, test } from '@playwright/test';
import { card } from './home-a';
import { openHomeLive } from './home-a-live';

test('H14 live-seeded unknown card shows Submit not confirmed with Retry', async ({ page }) => {
  await openHomeLive(page);
  const unknown = card(page, 'unknown');
  await expect(unknown.getByTestId('gen-badge')).toHaveText('Unknown');
  await expect(unknown.getByTestId('gen-prompt')).toHaveText('Submit not confirmed. Check status before retrying.');
  await expect(unknown).not.toHaveAttribute('data-state', 'failed');
  await expect(unknown.getByRole('button', { name: 'Retry' })).toBeVisible();
});
