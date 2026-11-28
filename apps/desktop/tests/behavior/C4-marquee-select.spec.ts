import { expect, test } from '@playwright/test';
import { launchApp, scriptAndSheet, type LiveApp } from './live-app';

// C4: with the select tool, a drag on the empty canvas draws the marquee and multi-selects; it does not pan.
// The marquee's dashed brand-mark look is Unspecified: bundle.css has no rule for React Flow's selection rect.
test.describe.configure({ timeout: 60_000 });
let live: LiveApp | undefined;
test.afterEach(async () => {
  await live?.close();
  live = undefined;
});

test('C4 a drag on the empty canvas draws the marquee and selects the nodes inside it', async () => {
  live = await launchApp();
  const { page } = live;
  const { script, sheet } = await scriptAndSheet(page);
  const flow = (await page.locator('.react-flow').boundingBox())!;
  const viewport = () => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
  // Zoom out so both nodes fit well inside the pane: a drag within ~40px of the pane edge auto-pans.
  await page.mouse.move(flow.x + flow.width / 2, flow.y + flow.height / 2);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 300);
  // The one-time fit runs once every node is measured: wait until the viewport is still.
  let before = await viewport();
  await expect.poll(async () => { const now = await viewport(); const still = now === before; before = now; return still; }, { intervals: [300] }).toBe(true);
  await page.mouse.move(flow.x + 80, flow.y + 80);
  await page.mouse.down();
  await page.mouse.move(flow.x + flow.width - 80, flow.y + flow.height - 80, { steps: 8 });
  await expect(page.locator('.react-flow__selection')).toBeVisible();
  await page.mouse.up();
  expect(await viewport()).toBe(before); // no pan
  for (const id of [script, sheet]) await expect(page.locator(`.react-flow__node[data-id="${id}"]`)).toHaveClass(/\bselected\b/);
});
