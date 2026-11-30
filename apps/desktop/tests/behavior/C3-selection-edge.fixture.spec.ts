import { expect, test, type Page } from '@playwright/test';

// Headless replacement for the app-launching C3-selection-edge.spec.ts (not edited, not run) on the live-seeded
// canvas-full-pipeline fixture: the edge leaving the selected node turns brand-mark (behavior-and-motion.md C3);
// the others stay 1.5px border-strong. The card says "incoming"; C3 (higher source) says "leaving": the spec follows C3
// (the fixture has no Idea node, so it selects Script and checks the edge to Scenes).
const tokenColor = (page: Page, token: string): Promise<string> =>
  page.evaluate((t) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${t})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, token);

const edgeLooks = (page: Page) =>
  page.locator('.react-flow__edge').evaluateAll((els) =>
    els.map((el) => {
      const path = el.querySelector('path.react-flow__edge-path')!;
      return { id: el.getAttribute('data-id') ?? '', cls: path.getAttribute('class'), stroke: getComputedStyle(path).stroke, width: getComputedStyle(path).strokeWidth };
    }),
  );

test('C3 selecting a node turns the edge leaving it brand-mark; edges touching no selected or running node stay 1.5px border-strong', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.locator('.react-flow__node-script')).toBeAttached({ timeout: 15_000 });
  await expect.poll(async () => (await edgeLooks(page)).length).toBeGreaterThan(1);
  const brand = await tokenColor(page, '--brand-mark');
  const strong = await tokenColor(page, '--border-strong');
  const script = (await page.locator('.react-flow__node-script').getAttribute('data-id'))!;
  const leaving = (e: { id: string }) => e.id.startsWith(`${script}->`);

  // Before: the Script edge is border-strong, 1.5px; k-edge only.
  const before = (await edgeLooks(page)).filter(leaving);
  expect(before.length).toBeGreaterThan(0);
  expect(before.every((e) => e.cls === 'react-flow__edge-path k-edge' && e.stroke === strong && e.width === '1.5px')).toBe(true);

  const node = page.locator('.react-flow__node-script');
  const box = (await node.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + 6);
  await expect(node).toHaveClass(/\bselected\b/);
  await expect.poll(async () => (await edgeLooks(page)).filter(leaving).every((e) => e.stroke === brand && /k-edge--active/.test(e.cls ?? ''))).toBe(true);
  // An edge that neither leaves Script nor touches a running node stays border-strong.
  const idle = (await edgeLooks(page)).filter((e) => !leaving(e) && !/k-edge--active/.test(e.cls ?? ''));
  expect(idle.every((e) => e.stroke === strong && e.width === '1.5px')).toBe(true);
});
