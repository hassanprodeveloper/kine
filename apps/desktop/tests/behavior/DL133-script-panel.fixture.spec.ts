import { expect, test } from '@playwright/test';

// DL-133 (2): Open on the Script node opens the docked Script panel; Esc and Close return focus to Open.
test.use({ viewport: { width: 1440, height: 900 } });

test('Open shows the Script panel; Esc and Close return focus; Enter opens (C10); contents stay inside', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const node = page.getByTestId('script-node');
  const open = node.getByRole('button', { name: 'Open' });
  await expect(open).toBeVisible({ timeout: 15_000 });
  await open.click();
  const panel = page.getByRole('complementary', { name: 'Script panel' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('tab', { name: 'v1' })).toHaveAttribute('aria-selected', 'true');
  const text = panel.getByTestId('script-panel-text');
  await expect(text).toContainText(/INT\./);

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(open).toBeFocused();

  await open.click();
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel).toHaveCount(0);
  await expect(open).toBeFocused();

  // C10: Enter on the focused node opens the panel.
  await page.locator('.react-flow__node').filter({ has: node }).focus();
  await page.keyboard.press('Enter');
  await expect(panel).toBeVisible();

  const out = await panel.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const bad = [...el.querySelectorAll('*')].filter((c) => { const b = c.getBoundingClientRect(); return b.width > 0 && (b.left < r.left - 1 || b.right > r.right + 1 || b.top < r.top - 1 || b.bottom > r.bottom + 1); }).length;
    const t = el.querySelector<HTMLElement>('[data-testid="script-panel-text"]')!;
    return { bad, sw: t.scrollWidth, cw: t.clientWidth };
  });
  expect(out.bad).toBe(0);
  expect(out.sw).toBeLessThanOrEqual(out.cw);
});
