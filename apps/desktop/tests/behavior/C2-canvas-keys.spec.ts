import { expect, test } from '@playwright/test';

// C2 (headless, live-seeded fixture, DL-72): ⇧1 fit, V and H unbound, Space held pans; tooltips show the keys with the kit Keyboard (G10).
const tb = (page: import('@playwright/test').Page) => page.getByRole('toolbar', { name: 'Canvas tools' });
const transform = (page: import('@playwright/test').Page) => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);

test.beforeEach(async ({ page }) => {
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
});

test('C2 the toolbar has no Select or Hand, and V and H do nothing', async ({ page }) => {
  await expect(tb(page).getByRole('button', { name: 'Select' })).toHaveCount(0);
  await expect(tb(page).getByRole('button', { name: 'Hand' })).toHaveCount(0);
  const before = await transform(page);
  await page.keyboard.press('v');
  await page.keyboard.press('h');
  expect(await transform(page)).toBe(before);
  await expect(tb(page).locator('[aria-pressed]')).toHaveCount(0);
});

test('C2 Shift+1 fits the view', async ({ page }) => {
  await page.getByRole('toolbar', { name: 'Zoom' }).getByRole('button', { name: 'Zoom in' }).click();
  const zoomed = await transform(page);
  await page.keyboard.press('Shift+Digit1');
  await expect.poll(() => transform(page)).not.toBe(zoomed);
});

test('C2 Space held pans with the left button', async ({ page }) => {
  const box = (await page.locator('.react-flow').boundingBox())!;
  // Fit and zoom out so (80,120) is bare pane, as in C4.
  await tb(page).getByRole('button', { name: 'Fit to screen' }).click();
  await page.getByRole('toolbar', { name: 'Zoom' }).getByRole('button', { name: 'Zoom out' }).click();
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
  const tips = [];
  for (const name of ['Fit to screen', 'Tidy up']) {
    // The kit tooltip opens on keyboard focus (as M3-kit-fade does): focus the neighbouring tool, then arrow onto this one.
    const fit = name === 'Fit to screen';
    await tb(page).getByRole('button', { name: fit ? 'Tidy up' : 'Fit to screen' }).focus();
    await page.keyboard.press(fit ? 'ArrowLeft' : 'ArrowRight');
    const tip = page.getByRole('tooltip', { name: new RegExp(name) });
    await expect(tip).toBeVisible();
    tips.push(await tip.evaluate((e) => ({ text: [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(''), keys: [...e.querySelectorAll('kbd')].map((k) => k.textContent) })));
  }
  expect(tips).toEqual([
    { text: 'Fit to screen', keys: expect.arrayContaining(['1']) },
    { text: 'Tidy up', keys: ['⇧', 'T'] },
  ]);
});

test('C2 Shift+F10 on the focused canvas opens the Canvas menu and Escape closes it', async ({ page }) => {
  const node = page.locator('.react-flow__node').first();
  await node.focus();
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu', { name: 'Canvas menu' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /Tidy up/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(node).toBeFocused();
});
