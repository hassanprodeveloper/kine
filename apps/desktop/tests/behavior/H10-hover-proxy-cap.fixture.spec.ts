import { expect, test } from '@playwright/test';
import { openHomeLive } from './home-a-live';

test('H10 on Home: hovering ready video cards plays muted proxies, at most four; leaving stops them', async ({ page }) => {
  await openHomeLive(page);
  const cards = page.locator('[data-testid="gen-card"][data-state="ready"]').filter({ has: page.getByTestId('gen-play') });
  const n = await cards.count();
  expect(n).toBeGreaterThan(0);
  await expect(page.locator('[data-testid="gen-card"] video')).toHaveCount(0);
  const hovered = Math.min(n, 5);
  for (let i = 0; i < hovered; i++) {
    await cards.nth(i).getByTestId('gen-thumb').hover();
    await expect(cards.nth(i).locator('video')).toHaveCount(1);
    expect(await cards.nth(i).locator('video').evaluate((el: HTMLVideoElement) => el.muted)).toBe(true);
  }
  expect(await page.locator('[data-testid="gen-card"] video').count()).toBeLessThanOrEqual(4);
  await page.mouse.move(1, 1);
  await expect(page.locator('[data-testid="gen-card"] video')).toHaveCount(0);
});
