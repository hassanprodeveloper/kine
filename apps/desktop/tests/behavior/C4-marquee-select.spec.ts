import { expect, test } from '@playwright/test';
import { launchApp, scriptAndSheet, tokenColor, type LiveApp } from './live-app';

// C4: with the select tool, a drag on the empty canvas draws the marquee and multi-selects; it does not pan.
// The marquee is dashed brand-mark (C4); the Hand tool turns the drag into a pan.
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
  // C4: the marquee is a dashed brand-mark rectangle.
  const look = await page.locator('.react-flow__selection').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { style: cs.borderTopStyle, color: cs.borderTopColor };
  });
  expect(look.style).toBe('dashed');
  expect(look.color).toBe(await tokenColor(page, '--brand-mark'));
  await page.mouse.up();
  expect(await viewport()).toBe(before); // no pan
  for (const id of [script, sheet]) await expect(page.locator(`.react-flow__node[data-id="${id}"]`)).toHaveClass(/\bselected\b/);
});

test('C4 with the Hand tool the same drag pans and draws no marquee; Select brings the marquee back', async () => {
  live = await launchApp();
  const { page } = live;
  await scriptAndSheet(page);
  const flow = (await page.locator('.react-flow').boundingBox())!;
  const viewport = () => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);
  let before = await viewport();
  await expect.poll(async () => { const now = await viewport(); const still = now === before; before = now; return still; }, { intervals: [300] }).toBe(true);
  const select = page.getByRole('button', { name: 'Select' });
  const hand = page.getByRole('button', { name: 'Hand' });
  await expect(select).toHaveClass(/k-iconbtn--active/);

  await hand.click();
  await expect(hand).toHaveClass(/k-iconbtn--active/);
  await expect(select).not.toHaveClass(/k-iconbtn--active/);
  await page.mouse.move(flow.x + 80, flow.y + 120);
  await page.mouse.down();
  await page.mouse.move(flow.x + 160, flow.y + 180, { steps: 6 });
  await expect(page.locator('.react-flow__selection')).toHaveCount(0);
  await page.mouse.up();
  expect(await viewport()).not.toBe(before); // panned

  await select.click();
  await expect(select).toHaveClass(/k-iconbtn--active/);
  await page.mouse.move(flow.x + 80, flow.y + 120);
  await page.mouse.down();
  await page.mouse.move(flow.x + 160, flow.y + 180, { steps: 6 });
  await expect(page.locator('.react-flow__selection')).toBeVisible();
  await page.mouse.up();
});
