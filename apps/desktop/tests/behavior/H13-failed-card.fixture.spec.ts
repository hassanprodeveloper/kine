import { expect, test } from '@playwright/test';
import { card, tokenColor } from './home-a';
import { openHomeLive } from './home-a-live';

// H13 on the live Home screen (history rows from the seed). The reason text is not on the history row yet: not asserted here.
test('H13 live-seeded failed card has a danger border and Retry', async ({ page }) => {
  await openHomeLive(page);
  const failed = card(page, 'failed');
  await expect(failed).toHaveCount(1);
  await expect(failed).toHaveAttribute('data-state', 'failed');
  await expect(failed).toHaveCSS('border-top-color', await tokenColor(page, '--danger'));
  await expect(failed.getByTestId('gen-badge')).toHaveText('Failed');
  await expect(failed.getByRole('button', { name: 'Retry' })).toBeVisible();
});
