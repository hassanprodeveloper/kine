import { expect, test, type Page } from '@playwright/test';

// C3: a selected node has a 2px brand-mark outline and no fill change; the edge leaving it turns brand-mark.
// Presentational fixture: the selection comes in as `&selected=<node id>` (the live canvas wires the click later).
const frame = (page: Page, id: string) =>
  page.locator(`[data-node="${id}"]`).evaluate((el) => {
    const cs = getComputedStyle(el);
    const probe = document.createElement('span');
    probe.style.color = 'var(--brand-mark)';
    document.body.appendChild(probe);
    const brand = getComputedStyle(probe).color;
    probe.remove();
    return { outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, outlineColor: cs.outlineColor, background: cs.backgroundColor, brand };
  });

const stroke = (page: Page, edgeId: string) =>
  page.locator(`[data-edge="${edgeId}"]`).evaluate((el) => ({ cls: el.getAttribute('class'), stroke: getComputedStyle(el).stroke }));

test('C3 the selected node gets a 2px brand-mark outline, keeps its fill, and its outgoing edges turn brand-mark', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline');
  await page.locator('[data-node="script"]').waitFor();
  const before = await frame(page, 'script');
  expect(before.outlineStyle).toBe('none');
  for (const e of ['script-ali', 'script-scenes']) expect((await stroke(page, e)).cls).toBe('k-edge');

  await page.goto('/?fixture=canvas-full-pipeline&selected=script');
  await page.locator('[data-node="script"]').waitFor();
  const after = await frame(page, 'script');
  expect(after).toMatchObject({ outlineStyle: 'solid', outlineWidth: '2px', outlineColor: after.brand });
  expect(after.background).toBe(before.background);

  for (const e of ['script-ali', 'script-mara', 'script-ferryDeck', 'script-ticket', 'script-scenes']) {
    const s = await stroke(page, e);
    expect(s.cls, e).toBe('k-edge k-edge--active');
    expect(s.stroke, e).toBe(after.brand);
  }
  // The edge into the selected node is not leaving it.
  expect((await stroke(page, 'idea-script')).cls).toBe('k-edge');
});
