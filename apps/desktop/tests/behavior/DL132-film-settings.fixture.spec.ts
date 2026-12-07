import { expect, test, type Page } from '@playwright/test';

// DL-132 (1)–(4): the Film settings node on the root canvas.
const URL = '/?fixture=canvas-film-settings&source=live';
type Sent = { type: string; payload: unknown }[];
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
const DIALOGS: [string, string][] = [
  ['Edit brief', 'Edit brief'], ['Preferences', 'Preferences'], ['Style', 'Style'], ['Credits', 'Credits and rights'],
  ['Director review', 'Director review'], ['Guide', 'Film guide'], ['Film context', 'Film context'], ['Lessons', 'Lessons'],
];

test('DL132 the node shows the title and eight buttons', async ({ page }) => {
  await page.goto(URL);
  const node = page.getByTestId('film-settings-node');
  await expect(node).toBeVisible();
  await expect(node).toContainText('Film settings');
  await expect(node.getByRole('button')).toHaveCount(8);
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
