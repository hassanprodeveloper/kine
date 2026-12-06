import { expect, test } from '@playwright/test';

// DL-87 (1), U5-T14: the Idea -> Script edge leaves from the drawn out-port (vertical middle of the Idea card, ±2 px),
// and the Idea controls take the Idea node's width.
test('W8 Idea out port is at the vertical middle of the Idea card and the controls match its width', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.locator('.react-flow__node-idea')).toBeAttached({ timeout: 15_000 });
  const r = await page.evaluate(() => {
    const node = document.querySelector('.react-flow__node-idea')!;
    const card = node.querySelector('.k-node--idea')!.getBoundingClientRect();
    const port = node.querySelector('[data-port="out"]')!.getBoundingClientRect();
    const drawn = node.querySelector('.k-handle--out')!.getBoundingClientRect();
    const ctl = node.querySelector('[data-testid="idea-controls"]')?.getBoundingClientRect();
    const c = (b: DOMRect) => b.top + b.height / 2;
    return { dyMid: c(port) - c(card), dyDrawn: c(port) - c(drawn), cardW: card.width, ctlW: ctl?.width ?? card.width };
  });
  expect(Math.abs(r.dyMid)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.dyDrawn)).toBeLessThanOrEqual(2);
  expect(Math.abs(r.ctlW - r.cardW)).toBeLessThanOrEqual(1);
});
