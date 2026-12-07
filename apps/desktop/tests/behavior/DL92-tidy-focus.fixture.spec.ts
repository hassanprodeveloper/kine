import { expect, test, type Page } from '@playwright/test';
import { exposeLayout } from './layout-hook';

// DL-92 (live-seeded fixture): Tidy up keeps a readable zoom (>= 70 %) and centres the selected node, else the first
// pipeline node; Fit to screen still fits every node.
async function ready(page: Page): Promise<void> {
  await exposeLayout(page);
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
}

async function settle(page: Page): Promise<void> {
  let prev = '';
  await expect
    .poll(async () => {
      const now = await page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
      const still = now === prev;
      prev = now;
      return still;
    }, { intervals: [300], timeout: 10_000 })
    .toBe(true);
}

const scale = (page: Page): Promise<number> =>
  page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);

// Wait for the end state: the arrange round trip precedes the move, so "still" alone can be read before it starts.
async function tidied(page: Page): Promise<void> {
  await expect.poll(() => scale(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(0.7);
  await settle(page);
}

async function zoomOutTo40(page: Page): Promise<void> {
  const out = page.getByRole('toolbar', { name: 'Zoom' }).getByRole('button', { name: 'Zoom out' });
  for (let i = 0; i < 30 && (await scale(page)) > 0.42; i++) await out.click();
  await settle(page);
  expect(await scale(page)).toBeLessThan(0.7);
}

async function centreOffset(page: Page, node: ReturnType<Page['locator']>): Promise<{ dx: number; dy: number }> {
  const pane = (await page.locator('.react-flow').boundingBox())!;
  const b = (await node.boundingBox())!;
  return { dx: b.x + b.width / 2 - (pane.x + pane.width / 2), dy: b.y + b.height / 2 - (pane.y + pane.height / 2) };
}

test('DL92 Tidy up with the Scenes node selected zooms to >= 70 % and centres it', async ({ page }) => {
  await ready(page);
  await zoomOutTo40(page);
  const scenes = page.getByTestId('scenes-node');
  await scenes.click({ force: true });
  await expect(page.locator('.react-flow__node').filter({ has: scenes })).toHaveClass(/selected/);
  await page.getByRole('toolbar', { name: 'Canvas tools' }).getByRole('button', { name: 'Tidy up' }).click();
  await tidied(page);
  const { dx, dy } = await centreOffset(page, page.locator('.react-flow__node').filter({ has: scenes }));
  expect(Math.abs(dx)).toBeLessThanOrEqual(4);
  expect(Math.abs(dy)).toBeLessThanOrEqual(4);
});

test('DL92 with nothing selected Tidy up centres the first pipeline node; Fit to screen fits all', async ({ page }) => {
  await ready(page);
  await zoomOutTo40(page);
  await page.evaluate(() => {
    const st = (window as unknown as { __kineStore: { setState(f: (s: { ui: object }) => object): void } }).__kineStore;
    st.setState((s) => ({ ui: { ...s.ui, selection: null, rightPanel: null } }));
  });
  await page.getByRole('toolbar', { name: 'Canvas tools' }).getByRole('button', { name: 'Tidy up' }).click();
  await tidied(page);
  const first = page.locator('.react-flow__node').filter({ has: page.getByTestId('idea-node') });
  const { dx, dy } = await centreOffset(page, first);
  expect(Math.abs(dx)).toBeLessThanOrEqual(4);
  expect(Math.abs(dy)).toBeLessThanOrEqual(4);
  await page.getByRole('toolbar', { name: 'Canvas tools' }).getByRole('button', { name: 'Fit to screen' }).click();
  await settle(page);
  const pane = (await page.locator('.react-flow').boundingBox())!;
  const nodes = page.locator('.react-flow__node');
  for (let i = 0; i < (await nodes.count()); i++) {
    const b = (await nodes.nth(i).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(pane.x - 1);
    expect(b.x + b.width).toBeLessThanOrEqual(pane.x + pane.width + 1);
  }
});
