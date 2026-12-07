import { expect, test } from '@playwright/test';

// DUX15: initial focus on Home (Prompt) and on opening a film (first node); Tab leaves the node.
test('DUX15: Home focuses the Prompt after load', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  await page.getByTestId('history-grid').waitFor();
  await expect(page.getByRole('textbox', { name: 'Prompt' })).toBeFocused();
  expect(await page.evaluate(() => (document.querySelector('main') as HTMLElement).scrollTop)).toBe(0);
});

test('DUX15: a film focuses a node and Tab leaves it', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await page.locator('[data-testid="root-canvas"] .react-flow__node').first().waitFor();
  await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('react-flow__node') ?? false)).toBe(true);
  await page.keyboard.press('Tab');
  await expect.poll(() => page.evaluate(() => document.activeElement !== document.body && !document.activeElement?.classList.contains('react-flow__node'))).toBe(true);
});
