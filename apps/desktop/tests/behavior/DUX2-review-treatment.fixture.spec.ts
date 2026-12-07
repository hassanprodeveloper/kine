import { expect, test } from '@playwright/test';

// DUX2 + DUX5 on the Film node's Director review and the Script node's Treatment dialog (U6-T04), live-seeded canvas fixture.
test.use({ viewport: { width: 1100, height: 700 } });

const fits = async (page: import('@playwright/test').Page, name: string, footerButton: string): Promise<void> => {
  const dialog = page.getByRole('dialog', { name });
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(700);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(1100);
  await expect(dialog.getByRole('heading', { name })).toBeInViewport();
  await expect(dialog.getByRole('button', { name: footerButton })).toBeInViewport();
};

test('DUX2 Treatment: a backdrop click leaves the edit form open, Escape closes it', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const script = page.getByTestId('script-node');
  await script.getByRole('button', { name: 'Open' }).click({ timeout: 15_000 });
  await page.getByRole('complementary', { name: 'Script panel' }).getByRole('button', { name: 'Treatment' }).click();
  const dialog = page.getByRole('dialog', { name: 'Treatment' });
  await expect(dialog).toBeVisible();
  await fits(page, 'Treatment', 'Edit');
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible();
  await fits(page, 'Treatment', 'Save');
  await page.mouse.click(5, 650);
  await expect(dialog).toBeVisible();
  // The backdrop press moves focus; let two frames pass so Escape is not sent mid-move (the panel beside the canvas makes that visible).
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('DUX2 Director review: a backdrop click closes it', async ({ page }) => {
  await page.goto('/?fixture=canvas-film-settings&source=live');
  await page.getByTestId('film-settings-node').getByRole('button', { name: 'Director review' }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Director review' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('review-fix').first()).toBeVisible();
  await fits(page, 'Director review', 'Close');
  await page.mouse.click(5, 650);
  await expect(dialog).toBeHidden();
});
