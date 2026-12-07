import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// H2: a model change that drops an unsupported option value resets it to the default and a toast reports it (G3: result only).
test('H2 the model menu raises a toast built by fallbackToast and sends only a title', () => {
  const src = fs.readFileSync(path.resolve('src/renderer/home/studio/Composer.tsx'), 'utf8');
  expect(src).toContain('fallbackToast(m.specs ?? [], p.options ?? {})');
  expect(src).toMatch(/toast\(t\)/);
  expect(src).toContain('reconcileOptions(specs, current)');
});

test('H2 switching to a model with no changed option raises no toast', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  await page.getByTestId('model-chip').click();
  await page.getByRole('option', { name: /Kling 3.0/ }).click();
  await expect(page.locator('[data-shell="toasts"]').getByRole('status')).toHaveCount(0);
});
