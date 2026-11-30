import { expect, test, type Page } from '@playwright/test';

// Headless replacement for the app-launching C4-marquee-select.spec.ts (not edited, not run) on the live-seeded
// fixture (PLAN.final S2-T19): the marquee is dashed brand-mark and multi-selects without panning; the Hand tool
// turns the same drag into a pan and draws no marquee; Select brings the marquee back.
type Box = { x: number; y: number; width: number; height: number };

const transform = (page: Page) => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);

const tokenColor = (page: Page, token: string): Promise<string> =>
  page.evaluate((t) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${t})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, token);

async function ready(page: Page): Promise<Box> {
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
  // Fit then zoom out so the nodes sit well inside the pane: a drag within ~40px of the pane edge auto-pans.
  const pill = page.locator('.k-zoom');
  await page.locator('.k-ctoolbar').getByRole('button', { name: 'Fit to screen' }).click();
  await pill.getByRole('button', { name: 'Zoom out' }).click();
  let before = await transform(page);
  await expect.poll(async () => { const now = await transform(page); const still = now === before; before = now; return still; }, { intervals: [300] }).toBe(true);
  return (await page.locator('.react-flow').boundingBox())!;
}

async function drag(page: Page, flow: Box, dx: number, dy: number): Promise<void> {
  await page.mouse.move(flow.x + 80, flow.y + 120);
  await page.mouse.down();
  await page.mouse.move(flow.x + 80 + dx, flow.y + 120 + dy, { steps: 8 });
}

test('C4 a drag on the empty canvas draws a dashed brand-mark marquee and selects the nodes inside it', async ({ page }) => {
  const flow = await ready(page);
  const before = await transform(page);
  await drag(page, flow, flow.width - 160, flow.height - 240);
  const marquee = page.locator('.react-flow__selection');
  await expect(marquee).toBeVisible();
  const look = await marquee.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { style: cs.borderTopStyle, color: cs.borderTopColor };
  });
  expect(look.style).toBe('dashed');
  expect(look.color).toBe(await tokenColor(page, '--brand-mark'));
  await page.mouse.up();
  expect(await transform(page)).toBe(before); // no pan
  await expect.poll(() => page.locator('.react-flow__node.selected').count()).toBeGreaterThan(1);
});

test('C4 with the Hand tool the same drag pans and draws no marquee; Select brings the marquee back', async ({ page }) => {
  const flow = await ready(page);
  const select = page.getByRole('button', { name: 'Select' });
  const hand = page.getByRole('button', { name: 'Hand' });
  await expect(select).toHaveClass(/k-iconbtn--active/);

  await hand.click();
  await expect(hand).toHaveClass(/k-iconbtn--active/);
  await expect(select).not.toHaveClass(/k-iconbtn--active/);
  const before = await transform(page);
  await drag(page, flow, 80, 60);
  await expect(page.locator('.react-flow__selection')).toHaveCount(0);
  await page.mouse.up();
  expect(await transform(page)).not.toBe(before); // panned

  await select.click();
  await expect(select).toHaveClass(/k-iconbtn--active/);
  await drag(page, flow, 80, 60);
  await expect(page.locator('.react-flow__selection')).toBeVisible();
  await page.mouse.up();
});
