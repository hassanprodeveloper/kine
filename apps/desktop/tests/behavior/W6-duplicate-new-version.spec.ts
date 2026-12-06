import { expect, test } from '@playwright/test';

// W6 on the live-seeded canvas (approved Script): the footer offers "Duplicate as new version" and sends `script.duplicate`
// for the approved version (DL-69). The stub bridge acknowledges commands with null and sends no frames.
test.use({ viewport: { width: 3528, height: 1560 } });

test('W6 live-seeded: Duplicate as new version sends script.duplicate for the approved version', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const script = page.getByTestId('script-node');
  await expect(script).toContainText('Read-only after approval. Duplicate to change the story.');
  await expect(script.getByRole('button', { name: 'Open' })).toBeVisible();
  await script.getByRole('button', { name: 'Duplicate as new version' }).click();
  const cmds = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string; payload: unknown }[] }).__kineFixtureCommands);
  const dup = cmds.filter((c) => c.type === 'script.duplicate');
  expect(dup).toHaveLength(1);
  expect(dup[0]!.payload).toEqual({ versionId: expect.any(String) });
});

test('W6 static: the drawn Script footer has Duplicate as new version and Open', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline');
  const node = page.locator('[data-kind="script"]').first();
  await expect(node.getByRole('button', { name: 'Duplicate as new version' })).toBeVisible();
  await expect(node.getByRole('button', { name: 'Open' })).toBeVisible();
});
