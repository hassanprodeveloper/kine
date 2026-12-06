import { expect, test } from '@playwright/test';
import { card, openHomeA } from './home-a';

// H14: unknown card shows "Submit not confirmed". (Retry checking status first needs the backend: blocked, D2.)
test('H14 unknown card shows Submit not confirmed with a warning badge and Retry', async ({ page }) => {
  await openHomeA(page);
  const unknown = card(page, 'unknown');
  await expect(unknown.getByTestId('gen-badge')).toHaveText('Unknown');
  await expect(unknown.getByTestId('gen-prompt')).toHaveText('Submit not confirmed. Check status before retrying.');
  await expect(unknown).not.toHaveAttribute('data-state', 'failed');
  await expect(unknown.getByRole('button', { name: 'Retry' })).toBeVisible();
});
