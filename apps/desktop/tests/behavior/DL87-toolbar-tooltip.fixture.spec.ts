import { expect, test } from '@playwright/test';

// DL-87 (2): focusing a bottom-toolbar button (the kit tooltip opens on keyboard focus, as M3-kit-fade does) opens its tooltip above the toolbar, clear of the status bar.
test('DL87 Tidy up tooltip opens above the toolbar and misses the status bar', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const toolbar = page.getByRole('toolbar', { name: 'Canvas tools' });
  await expect(toolbar).toBeVisible({ timeout: 15_000 });
  // Keyboard focus by arrow from the neighbouring tool (as C2 does); a programmatic focus plus Tab round trip is flaky under load.
  await toolbar.getByRole('button', { name: 'Fit to screen' }).focus();
  await page.keyboard.press('ArrowRight');
  const tip = page.getByRole('tooltip', { name: /Tidy up/ });
  await expect(tip).toBeVisible();
  const t = (await tip.boundingBox())!;
  const bar = (await toolbar.boundingBox())!;
  expect(t.y + t.height).toBeLessThanOrEqual(bar.y + 1);
  const status = await page.locator('[data-shell="statusbar"]').boundingBox();
  if (status) expect(t.y + t.height <= status.y || t.y >= status.y + status.height).toBe(true);
});
