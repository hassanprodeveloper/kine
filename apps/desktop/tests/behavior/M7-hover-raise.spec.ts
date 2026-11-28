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

test('M7 k-btn and k-chip hover use surface-hover with no transform or shadow', async ({ page }) => {
  await openHomeA(page);
  const hover = await tokenColor(page, '--surface-hover');
  for (const el of [page.locator('.k-gen[data-state="failed"]').getByRole('button', { name: 'Retry' }), page.getByRole('button', { name: 'Favorites' })]) {
    await el.hover();
    await expect(el).toHaveCSS('background-color', hover);
    await expect(el).toHaveCSS('transform', 'none');
    await expect(el).toHaveCSS('box-shadow', 'none');
  }
});
