import { expect, test } from '@playwright/test';

// W1/W5 on the live-seeded canvas: an Idea node renders when one exists (logline, structure, chips, Edit, Regenerate, both
// inert), and the Script node is there without it being required (Skip is the default path; a new project has no Idea node).
test.use({ viewport: { width: 3528, height: 1560 } });

test('W5 live-seeded: the Idea node renders its content and its buttons do nothing', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const idea = page.getByTestId('idea-node');
  await expect(idea).toContainText('Optional');
  await expect(idea).toContainText('A ferry pilot on her last crossing');
  await expect(idea).toContainText('3 acts · 9 beats');
  for (const chip of ['Drama', 'Quiet', '24 min', 'Adults']) await expect(idea.locator('.k-mini', { hasText: chip })).toBeVisible();
  const before = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: unknown[] }).__kineFixtureCommands.length);
  await idea.getByRole('button', { name: 'Edit' }).click();
  await idea.getByRole('button', { name: 'Regenerate' }).click();
  const after = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: unknown[] }).__kineFixtureCommands.length);
  expect(after).toBe(before);
  await expect(page.getByTestId('script-node')).toBeVisible();
});
