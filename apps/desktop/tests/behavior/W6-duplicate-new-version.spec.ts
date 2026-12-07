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

  // DL-133 (3): the docked Script panel opens on the new draft v2 in edit mode; the node stays compact.
  const panel = page.getByRole('complementary', { name: 'Script panel' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('tab', { name: 'v2' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByRole('button', { name: 'Save as new version' })).toBeVisible();
  await expect(panel.getByRole('textbox', { name: 'Edit script' })).toBeVisible();
  await expect(script.getByRole('textbox')).toHaveCount(0);
  // The newest version v2 is an unapproved draft, so the node drops Duplicate (DL-69) and keeps Open; nothing else joins the footer.
  const foot = await script.locator('[data-part="foot"]').getByRole('button').allTextContents();
  expect(foot.length).toBeGreaterThan(0);
  for (const t of foot) expect(['Duplicate as new version', 'Open']).toContain(t);
  expect(foot).toContain('Open');
  const bad = await script.evaluate((el) => {
    const frame = el.querySelector('.k-node')!.getBoundingClientRect();
    return [...el.querySelectorAll('.k-node *:not(.k-handle)')].filter((c) => { const b = c.getBoundingClientRect(); return b.width > 0 && (b.left < frame.left - 1 || b.right > frame.right + 1 || b.top < frame.top - 1 || b.bottom > frame.bottom + 1); }).length;
  });
  expect(bad).toBe(0);
});

test('W6 static: the drawn Script footer has Duplicate as new version and Open', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline');
  const node = page.locator('[data-kind="script"]').first();
  await expect(node.getByRole('button', { name: 'Duplicate as new version' })).toBeVisible();
  await expect(node.getByRole('button', { name: 'Open' })).toBeVisible();
});
