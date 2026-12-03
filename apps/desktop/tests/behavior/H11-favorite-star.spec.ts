import { expect, test } from '@playwright/test';
import { openHomeA, tokenColor } from './home-a';

// H11: star on a ready card toggles favorite, aria-pressed reflects it, the filled star uses warning.
test('H11 the star toggles favorite with aria-pressed and a warning-coloured filled star', async ({ page }) => {
  await openHomeA(page);
  const warning = await tokenColor(page, '--warning');
  const card = page.locator('.k-gen', { hasText: 'Poster of a lone ferry on black water' });
  const star = card.getByRole('button', { name: 'Favorite' });
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(star.locator('svg')).toHaveAttribute('fill', 'none');

  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(star).toHaveClass(/k-fav--on/);
  await expect(star.locator('svg')).toHaveAttribute('fill', 'currentColor');
  await expect(star).toHaveCSS('color', warning);

  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(star).not.toHaveClass(/k-fav--on/);
});

test('H11 only ready cards carry a star', async ({ page }) => {
  await openHomeA(page);
  await expect(page.locator('.k-gen:not([data-state="ready"]) .k-fav')).toHaveCount(0);
  const ready = await page.locator('.k-gen[data-state="ready"]').count();
  await expect(page.locator('.k-gen[data-state="ready"] .k-fav')).toHaveCount(ready);
});
