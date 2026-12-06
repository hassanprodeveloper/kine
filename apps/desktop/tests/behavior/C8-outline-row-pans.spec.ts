import { expect, test } from '@playwright/test';

// C8 on the live-seeded canvas: clicking an outline row selects its node and pans the canvas to it.
const viewport = (page: import('@playwright/test').Page): Promise<string> =>
  page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);

test('C8 clicking an outline row selects its node and pans the canvas to it', async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  const tree = page.getByRole('treegrid', { name: 'Outline' });
  await expect(tree.getByRole('row', { name: 'Script', exact: true })).toBeVisible();
  const labels = (await tree.getByRole('row').allTextContents()).map((t) => t.trim());
  for (const l of ['Idea', 'Script', 'Elements', 'Scenes', 'Film', 'Video editor']) expect(labels).toContain(l);
  expect(labels.some((l) => l.startsWith('Sheets · '))).toBe(false); // DL-70: the Elements row replaces the Sheets groups
  expect(labels.some((l) => /^S\d\d /.test(l))).toBe(true);

  const before = await viewport(page);
  await tree.getByRole('row', { name: 'Film', exact: true }).click();
  const selected = tree.getByRole('row', { selected: true });
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveText('Film');
  await expect(page.locator('.react-flow__node.selected [data-kind="film"]')).toHaveCount(1);
  expect(await viewport(page)).not.toBe(before);

  // Keyboard activation does the same.
  await tree.getByRole('row', { name: 'Script', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(selected).toHaveText('Script');
  await expect(page.locator('.react-flow__node.selected [data-kind="script"]')).toHaveCount(1);
});
