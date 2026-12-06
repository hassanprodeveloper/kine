import { expect, test } from '@playwright/test';
import { openHomeA } from './home-a';

// H7: send puts a history card at the top at once; the prompt and the references stay in the composer.
test('H7 send adds a card first and keeps the prompt and references', async ({ page }) => {
  await openHomeA(page);
  const prompt = page.getByRole('textbox', { name: 'Prompt' });
  const text = await prompt.inputValue();
  const refs = await page.locator('[data-ref]').count();
  const cards = await page.getByTestId('gen-card').count();
  await page.getByRole('button', { name: 'Generate video' }).click();
  await expect(page.getByTestId('gen-card')).toHaveCount(cards + 1);
  await expect(page.getByTestId('gen-card').first()).toContainText(text);
  await expect(prompt).toHaveValue(text);
  await expect(page.locator('[data-ref]')).toHaveCount(refs);
});

test('H7 the Refine toggle is a pressed button and the card starts Refining', async ({ page }) => {
  await openHomeA(page);
  const refine = page.getByRole('button', { name: 'Refine prompt with Claude' });
  await expect(refine).toHaveAttribute('aria-pressed', 'false');
  await refine.click();
  await expect(refine).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Generate video' }).click();
  await expect(page.getByTestId('gen-card').first()).toHaveAttribute('data-state', 'refining');
});
