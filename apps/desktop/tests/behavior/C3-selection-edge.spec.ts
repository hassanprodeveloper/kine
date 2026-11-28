import { expect, test, type Page } from '@playwright/test';
import { launchApp, scriptAndSheet, tokenColor, type LiveApp } from './live-app';

// C3: selecting a node gives it a 2px brand-mark outline and turns the edge leaving it brand-mark.
// Live app (built with KINE_TEST_MODE=1): a Script node and one Sheet node, joined by the Script -> Sheet edge.
test.describe.configure({ timeout: 60_000 });
let live: LiveApp | undefined;
test.afterEach(async () => {
  await live?.close();
  live = undefined;
});


const edgePath = (page: Page) => page.locator('.react-flow__edge path.react-flow__edge-path');
const edgeLook = (page: Page) =>
  edgePath(page).evaluate((el) => ({ cls: el.getAttribute('class'), stroke: getComputedStyle(el).stroke, width: getComputedStyle(el).strokeWidth }));

/** Selects a node by clicking its top padding (its middle holds `nodrag` fields). */
async function select(page: Page, id: string): Promise<void> {
  const box = (await page.locator(`.react-flow__node[data-id="${id}"]`).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + 6);
  await expect(page.locator(`.react-flow__node[data-id="${id}"]`)).toHaveClass(/\bselected\b/);
}

test('C3 the edge leaving the selected node turns brand-mark; other edges stay 1.5px border-strong', async () => {
  live = await launchApp();
  const { page } = live;
  const { script, sheet } = await scriptAndSheet(page);
  const brand = await tokenColor(page, '--brand-mark');
  const strong = await tokenColor(page, '--border-strong');

  await expect(edgePath(page)).toHaveCount(1);
  expect(await edgeLook(page)).toEqual({ cls: 'react-flow__edge-path k-edge', stroke: strong, width: '1.5px' });
  // Both ends carry k-handle ports.
  await expect(page.locator(`.react-flow__node[data-id="${script}"] .k-handle.k-handle--out`)).toHaveCount(1);
  await expect(page.locator(`.react-flow__node[data-id="${sheet}"] .k-handle.k-handle--in`)).toHaveCount(1);

  await select(page, script);
  await expect.poll(() => edgeLook(page)).toEqual({ cls: 'react-flow__edge-path k-edge k-edge--active', stroke: brand, width: '1.5px' });

  // The edge goes into the sheet, it does not leave it: selecting the sheet leaves it border-strong.
  await select(page, sheet);
  await expect.poll(() => edgeLook(page)).toEqual({ cls: 'react-flow__edge-path k-edge', stroke: strong, width: '1.5px' });
});

test('C3 the selected node has a 2px brand-mark outline and keeps its fill', async () => {
  live = await launchApp();
  const { page } = live;
  const { script } = await scriptAndSheet(page);
  const frame = page.locator(`.react-flow__node[data-id="${script}"] .k-node`).first();
  // The outline belongs to the node component (k-node--selected, renderer/nodes): skip until the nodes are on k-node.
  test.skip((await frame.count()) === 0, 'renderer/nodes/* do not render k-node yet');
  const look = () => frame.evaluate((el) => ({ style: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth, color: getComputedStyle(el).outlineColor, fill: getComputedStyle(el).backgroundColor }));
  const before = await look();
  await select(page, script);
  const brand = await tokenColor(page, '--brand-mark');
  await expect.poll(look).toEqual({ style: 'solid', width: '2px', color: brand, fill: before.fill });
});
