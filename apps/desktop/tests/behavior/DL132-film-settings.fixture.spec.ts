import { expect, test, type Page } from '@playwright/test';

// DL-132 (1)–(4): the Film settings node on the root canvas.
const URL = '/?fixture=canvas-film-settings&source=live';
type Sent = { type: string; payload: unknown }[];
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
const DIALOGS: [string, string][] = [
  ['Edit brief', 'Edit brief'], ['Preferences', 'Preferences'], ['Style', 'Style'], ['Credits', 'Credits and rights'],
  ['Director review', 'Director review'], ['Guide', 'Film guide'], ['Film context', 'Film context'], ['Lessons', 'Lessons'], ['Brain', 'Brain'],
];

test('DL132 the node shows the title and nine buttons', async ({ page }) => {
  await page.goto(URL);
  const node = page.getByTestId('film-settings-node');
  await expect(node).toBeVisible();
  await expect(node).toContainText('Film settings');
  await expect(node.getByRole('button')).toHaveCount(9);
  for (const [b] of DIALOGS) await expect(node.getByRole('button', { name: b, exact: true })).toBeVisible();
});

for (const [button, dialog] of DIALOGS) {
  test(`DL132 ${button} opens its dialog and Escape closes it, focus back on the button`, async ({ page }) => {
    await page.goto(URL);
    const node = page.getByTestId('film-settings-node');
    await node.getByRole('button', { name: button, exact: true }).focus();
    await page.keyboard.press('Enter');
    const d = page.getByRole('dialog', { name: dialog });
    await expect(d).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(d).toHaveCount(0);
    await expect(node.getByRole('button', { name: button, exact: true })).toBeFocused();
  });
}

test('DL132 no handles or edges, left of Script, and a drag sends no node command', async ({ page }) => {
  await page.goto(URL);
  const node = page.getByTestId('film-settings-node');
  await expect(node).toBeVisible();
  const flowNode = page.locator('.react-flow__node[data-id="film-settings:root"]');
  await expect(flowNode.locator('.react-flow__handle')).toHaveCount(0);
  const ids = await page.locator('[data-testid^="rf__edge-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''));
  expect(ids.some((i) => i.includes('film-settings:root'))).toBe(false);
  const a = (await flowNode.boundingBox())!;
  const script = (await page.locator('.react-flow__node-script').first().boundingBox())!;
  expect(a.x + a.width).toBeLessThanOrEqual(script.x);
  await page.mouse.move(a.x + a.width / 2, a.y + 12);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 60, a.y + 52, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  expect((await sent(page)).filter((c) => c.type === 'node.place' || c.type === 'node.update')).toEqual([]);
});

test('DL132 the Film node on the full pipeline keeps every element in its box and has only the exports', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const film = page.getByTestId('film-node');
  await expect(film).toBeVisible();
  const outside = await film.evaluate((root) => {
    const r = root.getBoundingClientRect();
    return Array.from(root.querySelectorAll('*'))
      .map((el) => ({ el, b: el.getBoundingClientRect() }))
      .filter(({ el, b }) => (b.width > 0 || b.height > 0) && !el.classList.contains('k-handle')) // ports straddle the border by design
      .filter(({ b }) => b.left < r.left - 1 || b.top < r.top - 1 || b.right > r.right + 1 || b.bottom > r.bottom + 1)
      .map(({ el, b }) => `${el.tagName}.${String(el.getAttribute('class'))} ${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}`);
  });
  expect(outside).toEqual([]);
  for (const name of ['Edit brief', 'Preferences', 'Style', 'Credits', 'Director review', 'Guide', 'Film context', 'Lessons', 'Brain']) {
    await expect(film.getByRole('button', { name: new RegExp(`^${name}`) })).toHaveCount(0);
  }
  await expect(film.getByRole('button', { name: 'Export clips' })).toBeVisible();
  await expect(film.getByRole('button', { name: 'Export timeline' })).toBeVisible();
});
