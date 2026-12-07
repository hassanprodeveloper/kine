import { expect, test, type Page } from '@playwright/test';

// G5 / DUX12 on the kit: every focusable control, or its field wrapper, shows a 2px solid --focus-ring outline with a 2px offset
// on keyboard focus; a mouse click shows none.
type Ring = { who: string; ok: boolean; seen: string };

const ringOfFocused = (page: Page, offset = '2px'): Promise<Ring | null> =>
  page.evaluate((want2) => {
    const el = document.activeElement as HTMLElement | null;
    if (el === null || el === document.body) return null;
    const probe = document.createElement('div');
    probe.style.outlineColor = 'var(--focus-ring)';
    document.body.appendChild(probe);
    const want = getComputedStyle(probe).outlineColor;
    probe.remove();
    const candidates: Element[] = [el];
    for (let a = el.parentElement, i = 0; a !== null && i < 4; a = a.parentElement, i++) candidates.push(a);
    const label = el.closest('label');
    if (label !== null) candidates.push(...Array.from(label.querySelectorAll('.indicator')));
    let seen = 'none';
    for (const c of candidates) {
      const cs = getComputedStyle(c);
      seen = `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineOffset} ${cs.outlineColor}`;
      if (cs.outlineStyle === 'solid' && cs.outlineWidth === '2px' && cs.outlineOffset === want2 && cs.outlineColor === want) {
        return { who: el.outerHTML.slice(0, 70), ok: true, seen };
      }
    }
    return { who: el.outerHTML.slice(0, 70), ok: false, seen };
  }, offset);

test('G5 kit: Tab through Controls and Overlays draws the 2px ring with 2px offset', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Open dialog' }).waitFor();
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    // the card covers the Controls and Overlays sections; the Lists section starts at the first Tab
    if (await page.evaluate(() => document.activeElement?.getAttribute('role') === 'tab')) break;
    const r = await ringOfFocused(page);
    if (r === null) continue;
    seen.add(r.who);
    expect(r.ok, `${r.who} -> ${r.seen}`).toBe(true);
  }
  expect(seen.size).toBeGreaterThan(18);
  for (const name of ['Primary', 'Actions', 'Open dialog']) {
    await page.getByRole('button', { name, exact: true }).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const r = await ringOfFocused(page);
    expect(r?.ok, `${name}: ${r?.seen}`).toBe(true);
  }
});

test('G5 kit: Tab and arrow focus in Lists and More draws the 2px ring inset (-2px offset, A-U0-T04-1)', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Open dialog' }).waitFor();
  const roles = new Set<string>();
  for (const name of ['Script', 'Shots']) {
    await page.getByRole('tab', { name }).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    const r = await ringOfFocused(page, '-2px');
    expect(r?.ok, `tab ${name}: ${r?.seen}`).toBe(true);
    roles.add('tab');
  }
  for (const [role, name] of [['listbox', 'Locations'], ['grid', 'Takes'], ['grid', 'Shots'], ['treegrid', 'Film outline']] as const) {
    await page.getByRole(role, { name }).focus();
    await page.keyboard.press('ArrowDown');
    const r = await ringOfFocused(page, '-2px');
    expect(r?.ok, `${role} ${name}: ${r?.seen}`).toBe(true);
    roles.add(role);
  }
  expect(roles.size).toBe(4);
});

test('G5 kit: a mouse click shows no ring', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Open dialog' }).waitFor();
  const btn = page.getByRole('button', { name: 'Secondary', exact: true });
  await btn.click();
  const style = await btn.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(style).toBe('none');
});
