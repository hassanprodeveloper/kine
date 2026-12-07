import { expect, test } from '@playwright/test';

// C10 on the live-seeded canvas-full-pipeline: nodes are focusable, Enter opens, arrows move focus along edges; G5 ring.
test.use({ viewport: { width: 1440, height: 1640 } });

test('C10 nodes take focus with a visible ring; arrows follow edges; Enter opens', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const nodes = page.locator('.react-flow__node');
  await expect(nodes.first()).toBeAttached({ timeout: 15_000 });
  const script = nodes.filter({ has: page.getByRole('button', { name: 'Open' }) }).first();
  await script.focus();
  const ring = await script.evaluate((el) => { const cs = getComputedStyle(el); return { style: cs.outlineStyle, width: cs.outlineWidth }; });
  expect(ring).toEqual({ style: 'solid', width: '2px' });
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement).dataset['id'])).not.toBe(await script.getAttribute('data-id'));
  await expect(page.locator('.react-flow__node:focus').getByTestId('elements-node')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.react-flow__node:focus').getByTestId('scenes-node')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('complementary', { name: 'Scene details' })).toBeVisible();
});

test('C10 Tab to a node shows the kit focus ring and no selection outline until selected', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const nodes = page.locator('.react-flow__node');
  await expect(nodes.first()).toBeAttached({ timeout: 15_000 });
  await nodes.first().focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const node = page.locator('.react-flow__node:focus').first();
  await expect(node).toBeAttached();
  const probe = (el: Element) => {
    const rgb = (v: string) => { const d = document.createElement('i'); d.style.color = v; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; };
    const cs = getComputedStyle(el);
    const inner = el.querySelector('[data-kind]');
    const ics = inner ? getComputedStyle(inner) : null;
    return {
      style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor, offset: cs.outlineOffset,
      ring: rgb(getComputedStyle(document.documentElement).getPropertyValue('--focus-ring').trim()),
      mark: rgb(getComputedStyle(document.documentElement).getPropertyValue('--brand-mark').trim()),
      innerStyle: ics ? ics.outlineStyle : 'none', innerColor: ics ? ics.outlineColor : '',
    };
  };
  const o = await node.evaluate(probe);
  expect(o.style).toBe('solid');
  expect(o.width).toBe('2px');
  expect(o.offset).toBe('2px');
  expect(o.color).toBe(o.ring);
  expect(o.innerStyle).toBe('none');
  await page.keyboard.press('Space');
  const sel = node.locator('[data-kind][data-selected="true"]');
  await expect(sel).toHaveCount(1);
  const s2 = await node.evaluate((el) => { const i = el.querySelector('[data-kind][data-selected="true"]') as HTMLElement; const cs = getComputedStyle(i); return { style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor }; });
  expect(s2.style).toBe('solid');
  expect(s2.width).toBe('2px');
  expect(s2.color).toBe(o.mark);
});
