import { expect, test } from '@playwright/test';
import { openHomeA, tokenColor } from './home-a';

// M7: hover raises a border from border to border-strong and a surface to surface-hover. No scale, lift or glow.
test('M7 history card hover raises the border to border-strong without transform or shadow', async ({ page }) => {
  await openHomeA(page);
  const card = page.locator('.k-gen[data-state="waiting"]');
  await expect(card).toHaveCSS('border-top-color', await tokenColor(page, '--border'));
  await card.hover();
  await expect(card).toHaveCSS('border-top-color', await tokenColor(page, '--border-strong'));
  await expect(card).toHaveCSS('transform', 'none');
  await expect(card).toHaveCSS('box-shadow', 'none');
});

test('M7 kit button and k-chip hover change the surface with no transform or shadow', async ({ page }) => {
  await openHomeA(page);
  const retry = page.locator('.k-gen[data-state="failed"]').getByRole('button', { name: 'Retry' });
  const chip = page.getByRole('button', { name: 'Favorites' });
  const bg = (el: typeof chip) => el.evaluate((n) => getComputedStyle(n).backgroundColor);
  const restRetry = await bg(retry);
  const restShadow = await retry.evaluate((n) => getComputedStyle(n).boxShadow); // the kit Button draws its edge as an inset 1px shadow
  await retry.hover();
  await expect.poll(() => bg(retry)).not.toBe(restRetry);
  await expect(retry).toHaveCSS('transform', 'none');
  await expect(retry).toHaveCSS('box-shadow', restShadow); // hover adds no lift or glow
  const restChip = await chip.evaluate((n) => getComputedStyle(n).boxShadow);
  await chip.hover();
  await expect(chip).toHaveCSS('background-color', await tokenColor(page, '--surface-hover'));
  await expect(chip).toHaveCSS('transform', 'none');
  await expect(chip).toHaveCSS('box-shadow', restChip);
});
