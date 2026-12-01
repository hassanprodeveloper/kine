import { expect, test } from '@playwright/test';

// C2 (headless, live-seeded fixture): V select, H hand, ⇧1 fit, Space held pans; tooltips show the keys with k-kbd (G10).
const tb = (page: import('@playwright/test').Page) => page.locator('.k-ctoolbar');
const transform = (page: import('@playwright/test').Page) => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);

test.beforeEach(async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
});

test('C2 H selects Hand, V selects Select', async ({ page }) => {
  await page.keyboard.press('h');
  await expect(tb(page).getByRole('button', { name: 'Hand' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('v');
  await expect(tb(page).getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true');
});

test('C2 Shift+1 fits the view', async ({ page }) => {
  await page.locator('.k-zoom').getByRole('button', { name: 'Zoom in' }).click();
  const zoomed = await transform(page);
  await page.keyboard.press('Shift+Digit1');
  await expect.poll(() => transform(page)).not.toBe(zoomed);
});

test('C2 Space held pans with the left button', async ({ page }) => {
  const box = (await page.locator('.react-flow').boundingBox())!;
  // Fit and zoom out so (80,120) is bare pane, as in C4.
  await tb(page).getByRole('button', { name: 'Fit to screen' }).click();
  await page.locator('.k-zoom').getByRole('button', { name: 'Zoom out' }).click();
  let prev = '';
  await expect.poll(async () => { const now = await transform(page); const still = now === prev; prev = now; return still; }, { intervals: [300] }).toBe(true);
  const before = await transform(page);
  await page.keyboard.down('Space');
  await page.mouse.move(box.x + 80, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 180, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  expect(await transform(page)).not.toBe(before);
});

test('C2 N and ⌘K are not bound; the toolbar tooltips show only label and key', async ({ page }) => {
  await page.keyboard.press('n');
  await page.keyboard.press('Control+k');
  await expect(tb(page).getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true');
  const tips = await tb(page).locator('[role=tooltip]').evaluateAll((els) => els.map((e) => ({ text: (e.firstChild as Text).textContent, keys: [...e.querySelectorAll('.k-kbd')].map((k) => k.textContent) })));
  expect(tips).toEqual([
    { text: 'Select', keys: ['V'] },
    { text: 'Hand', keys: ['H'] },
    { text: 'Add node', keys: [] },
    { text: 'Fit to screen', keys: expect.arrayContaining(['1']) },
    { text: 'Redo', keys: [] },
  ]);
});
