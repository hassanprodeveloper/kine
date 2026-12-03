import { expect, test } from '@playwright/test';

// C10 on the live-seeded canvas-full-pipeline: nodes are focusable, Enter opens, arrows move focus along edges; G5 ring.
test.use({ viewport: { width: 1440, height: 1640 } });

test('C10 nodes take focus with a visible ring; arrows follow edges; Enter opens', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const nodes = page.locator('.react-flow__node');
  await expect(nodes.first()).toBeAttached({ timeout: 15_000 });
  const script = nodes.filter({ has: page.getByRole('button', { name: 'Open' }) }).first();
  await script.focus();
  const ring = await script.evaluate((el) => { const cs = getComputedStyle(el); return { style: cs.outlineStyle, width: cs.outlineWidth }; });
  expect(ring).toEqual({ style: 'solid', width: '2px' });
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement).dataset['id'])).not.toBe(await script.getAttribute('data-id'));
  await expect(page.locator('.react-flow__node:focus').getByTestId('elements-node')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.react-flow__node:focus').getByTestId('scenes-node')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('complementary', { name: 'Scene details' })).toBeVisible();
});
