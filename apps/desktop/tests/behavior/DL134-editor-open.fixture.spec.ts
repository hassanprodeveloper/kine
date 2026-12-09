import { expect, test } from '@playwright/test';

// DL-134 (3): the Editor node, the Outline row and the view switch open the Editor view; Canvas returns.
test.use({ viewport: { width: 1440, height: 900 } });

test('Open editor, Canvas, Outline row; the editor contents stay inside', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const node = page.getByTestId('editor-node');
  const open = node.getByRole('button', { name: 'Open editor' });
  await expect(open).toBeVisible({ timeout: 15_000 });
  await open.click();
  const region = page.getByRole('region', { name: 'Video editor' });
  await expect(region).toBeVisible();
  for (const n of ['Media', 'Preview', 'Properties', 'Timeline']) await expect(region.getByRole('region', { name: n })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name: 'Editor' })).toBeChecked();

  const out = await region.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const bad = [...el.querySelectorAll('*')].filter((c) => { const b = c.getBoundingClientRect(); return b.width > 0 && (b.left < r.left - 1 || b.right > r.right + 1 || b.top < r.top - 1 || b.bottom > r.bottom + 1); }).length;
    return { bad, hs: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(out.bad).toBe(0);
  expect(out.hs).toBeLessThanOrEqual(0);

  await page.getByRole('radio', { name: 'Canvas' }).click();
  await expect(page.getByTestId('editor-node')).toBeVisible();
  await expect(region).toHaveCount(0);

  await page.getByRole('treegrid', { name: 'Outline' }).getByRole('row', { name: 'Video editor', exact: true }).click();
  await expect(region).toBeVisible();
});

// E0-F02: selection follows focus in the Outline, so arrowing onto "Video editor" must not open the editor; Enter or a click does.
test('Outline: ArrowDown onto Video editor keeps the canvas; Enter opens the editor', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.getByTestId('editor-node')).toBeVisible({ timeout: 15_000 });
  const rows = page.getByRole('treegrid', { name: 'Outline' }).getByRole('row');
  const last = rows.getByText('Video editor', { exact: true }).locator('xpath=ancestor::*[@role="row"]');
  await rows.first().focus();
  // Arrow through every row (the list grows as a scene row opens its shots) until "Video editor" has focus.
  for (let i = 0; i < 40; i++) {
    if (await last.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(last).toBeFocused();
  await expect(page.getByTestId('editor-node')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Video editor' })).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Video editor' })).toBeVisible();
});

test('Outline: Space on Video editor opens the editor', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.getByTestId('editor-node')).toBeVisible({ timeout: 15_000 });
  const rows = page.getByRole('treegrid', { name: 'Outline' }).getByRole('row');
  const last = rows.getByText('Video editor', { exact: true }).locator('xpath=ancestor::*[@role="row"]');
  await rows.first().focus();
  for (let i = 0; i < 40; i++) {
    if (await last.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(page.getByRole('region', { name: 'Video editor' })).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(page.getByRole('region', { name: 'Video editor' })).toBeVisible();
});
