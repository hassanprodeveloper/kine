import { expect, test } from '@playwright/test';
import { card, openHomeA, tokenColor } from './home-a';

// H13: failed card shows a red border, a one-line reason and Retry.
test('H13 failed card has a danger border, a one-line reason and Retry', async ({ page }) => {
  await openHomeA(page);
  const failed = card(page, 'failed');
  await expect(failed).toHaveCount(1);
  await expect(failed).toHaveAttribute('data-state', 'failed');
  await expect(failed).toHaveCSS('border-top-color', await tokenColor(page, '--danger'));
  await expect(failed.getByTestId('gen-badge')).toHaveText('Failed');
  // "One-line reason" is one sentence in one gen-error row. home-a-history.html itself wraps this sentence over two
  // rendered lines at the 4-column card width, so the rendered line count is not asserted.
  await expect(failed.getByTestId('gen-error')).toHaveCount(1);
  const reason = failed.getByTestId('gen-error').locator('span');
  await expect(reason).toHaveText('Content filter rejected the prompt.');
  expect((await reason.innerText()).includes('\n')).toBe(false);
  await expect(failed.getByRole('button', { name: 'Retry' })).toBeVisible();
});
