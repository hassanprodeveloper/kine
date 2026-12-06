import { expect, test } from '@playwright/test';

// C6/W4 on the live-seeded canvas: a failed or interrupted Shots node keeps its cards, takes the red or amber frame and
// shows Retry in its footer; a ready node shows none. Retry sends `node.retry`. The card's fake claude `invalid` run needs Electron (e2e is skipped, owner rule): not covered; the failed state comes from the seed.
test.use({ viewport: { width: 3528, height: 1560 } });

test('C6 failed and interrupted Shots nodes keep their output and show Retry', async ({ page }) => {
  await page.goto('/?fixture=node-retry&source=live');
  const nodes = page.getByTestId('shots-node');
  await expect(nodes).toHaveCount(3);
  await expect(nodes.nth(0).getByRole('button', { name: 'Retry' })).toHaveCount(0);
  for (const [i, frame] of [[1, 'interrupted'], [2, 'failed']] as const) {
    const node = nodes.nth(i);
    await expect(node.locator('[data-kind]')).toHaveAttribute('data-frame', frame);
    await expect(node.locator('[data-part="foot"]').getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(node.getByTestId('shots-strip').locator('[data-card-state], [data-testid="generation-card"]').first()).toBeAttached();
  }

  await nodes.nth(2).getByRole('button', { name: 'Retry' }).click();
  const failedId = await nodes.nth(2).getAttribute('data-node-id');
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string; payload: unknown }[] }).__kineFixtureCommands.filter((c) => c.type === 'node.retry'));
  expect(sent).toEqual([{ type: 'node.retry', payload: { id: failedId }, stream: expect.any(String) }]);
});
