import { expect, test } from '@playwright/test';
import { openHomeLive } from './home-a-live';

test('H11 live-seeded: only ready cards carry a star', async ({ page }) => {
  await openHomeLive(page);
  await expect(page.locator('[data-testid="gen-card"]:not([data-state="ready"]) button[aria-label="Favorite"]')).toHaveCount(0);
  const ready = await page.locator('[data-testid="gen-card"][data-state="ready"]').count();
  await expect(page.locator('[data-testid="gen-card"][data-state="ready"] button[aria-label="Favorite"]')).toHaveCount(ready);
});
