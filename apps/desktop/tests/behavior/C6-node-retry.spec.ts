import { expect, test } from '@playwright/test';

// C6/W4 on the live-seeded canvas: a failed or interrupted Shots node keeps its cards, takes the red or amber frame and
// shows Retry in its footer; a ready node shows none. Retry sends `node.retry` (unit-tested in ShotsNode.test.tsx).
test.use({ viewport: { width: 1440, height: 1640 } });

test('C6 failed and interrupted Shots nodes keep their output and show Retry', async ({ page }) => {
  await page.goto('/?fixture=node-retry&source=live');
  const nodes = page.getByTestId('shots-node');
  await expect(nodes).toHaveCount(3);
  await expect(nodes.nth(0).getByRole('button', { name: 'Retry' })).toHaveCount(0);
  for (const [i, frame] of [[1, 'interrupted'], [2, 'failed']] as const) {
    const node = nodes.nth(i);
    await expect(node.locator('.k-node')).toHaveClass(new RegExp(`k-node--${frame}`));
    await expect(node.locator('.k-node__foot').getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(node.getByTestId('shots-strip').locator('.k-vcard, [data-testid="generation-card"]').first()).toBeAttached();
  }
});
