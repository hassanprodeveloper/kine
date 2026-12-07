import { expect, test } from '@playwright/test';

// DL-133 (2): Open on the Script node opens the docked Script panel; Esc and Close return focus to Open.
test.use({ viewport: { width: 1440, height: 900 } });

test('Open shows the Script panel; Esc and Close return focus; Enter opens (C10); contents stay inside', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const node = page.getByTestId('script-node');
  const open = node.getByRole('button', { name: 'Open' });
  await expect(open).toBeVisible({ timeout: 15_000 });
  await open.click();
  const panel = page.getByRole('complementary', { name: 'Script panel' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('tab', { name: 'v1' })).toHaveAttribute('aria-selected', 'true');
  const text = panel.getByTestId('script-panel-text');
  await expect(text).toContainText(/INT\./);

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(open).toBeFocused();

  await open.click();
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel).toHaveCount(0);
  await expect(open).toBeFocused();

  // C10: Enter on the focused node opens the panel.
  await page.locator('.react-flow__node').filter({ has: node }).focus();
  await page.keyboard.press('Enter');
  await expect(panel).toBeVisible();

  const out = await panel.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const bad = [...el.querySelectorAll('*')].filter((c) => { const b = c.getBoundingClientRect(); return b.width > 0 && (b.left < r.left - 1 || b.right > r.right + 1 || b.top < r.top - 1 || b.bottom > r.bottom + 1); }).length;
    const t = el.querySelector<HTMLElement>('[data-testid="script-panel-text"]')!;
    return { bad, sw: t.scrollWidth, cw: t.clientWidth };
  });
  expect(out.bad).toBe(0);
  expect(out.sw).toBeLessThanOrEqual(out.cw);
});

type Sent = { type: string; payload: unknown }[];
const sent = (page: import('@playwright/test').Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

test('U13-T02 compact node: two footer buttons, everything inside the node, none of the panel buttons', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const node = page.getByTestId('script-node');
  await expect(node.getByRole('button', { name: 'Open' })).toBeVisible({ timeout: 15_000 });
  await expect(node.locator('[data-part="foot"]').getByRole('button')).toHaveText(['Duplicate as new version', 'Open']);
  for (const name of ['Treatment', 'Review script', 'Approve', 'Edit', 'Paste new']) await expect(node.getByRole('button', { name })).toHaveCount(0);
  const bad = await node.evaluate((el) => {
    const frame = el.querySelector('.k-node')!.getBoundingClientRect();
    return [...el.querySelectorAll('.k-node *:not(.k-handle)')].filter((c) => { const b = c.getBoundingClientRect(); return b.width > 0 && (b.left < frame.left - 1 || b.right > frame.right + 1 || b.top < frame.top - 1 || b.bottom > frame.bottom + 1); }).length;
  });
  expect(bad).toBe(0);
});

test('U13-T02 panel on an unapproved v2: actions, edit, treatment, review, scene link, older tab', async ({ page }) => {
  await page.goto('/?fixture=script-panel-draft&source=live');
  const panel = page.getByRole('complementary', { name: 'Script panel' });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await expect(panel.getByRole('tab')).toHaveText(['v1', 'v2']);
  await expect(panel.getByRole('tab', { name: 'v2' })).toHaveAttribute('aria-selected', 'true');
  for (const name of ['Approve', 'Edit', 'Paste new', 'Scenes skill', 'Treatment']) await expect(panel.getByRole('button', { name: new RegExp(`^${name}`) }).first()).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Review (script|again)$/ })).toBeVisible();

  // Review: one heading per area with problems; the long problem wraps inside the panel.
  await expect(panel.getByTestId('script-review-group')).toHaveCount(2);
  const fit = await panel.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const longest = [...el.querySelectorAll<HTMLElement>('[data-testid="script-problem"]')].sort((a, b) => b.textContent!.length - a.textContent!.length)[0]!;
    const b = longest.getBoundingClientRect();
    const body = el.querySelector<HTMLElement>('[class*="body"]')!;
    return { len: longest.textContent!.length, inside: b.left >= r.left - 1 && b.right <= r.right + 1, hscroll: body.scrollWidth > body.clientWidth };
  });
  expect(fit.len).toBeGreaterThan(200);
  expect(fit.inside).toBe(true);
  expect(fit.hscroll).toBe(false);

  // Treatment: Escape closes the dialog, the panel stays; a second Escape closes the panel.
  await panel.getByRole('button', { name: 'Treatment' }).click();
  const dialog = page.getByRole('dialog', { name: 'Treatment' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(panel).toBeVisible();

  // Edit and Cancel.
  await panel.getByRole('button', { name: 'Edit' }).click();
  await expect(panel.getByRole('textbox', { name: 'Edit script' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Save as new version' })).toBeVisible();
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel.getByRole('textbox')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Edit' })).toBeVisible();

  // Scene link selects the scene (the scene panel opens).
  await panel.getByRole('button', { name: /^Scene \d+$/ }).first().click();
  await expect(page.getByRole('complementary', { name: 'Scene details' })).toBeVisible();

  // Approve sends script.approve with v2's id.
  await page.goto('/?fixture=script-panel-draft&source=live');
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await panel.getByRole('button', { name: 'Approve' }).click();
  const approve = (await sent(page)).filter((c) => c.type === 'script.approve');
  expect(approve).toHaveLength(1);
  expect(approve[0]!.payload).toEqual({ versionId: `01JFX${'3'.padStart(21, '0')}` });

  // Picking v1 (approved, not the newest) shows read-only v1.
  await panel.getByRole('tab', { name: 'v1' }).click();
  await expect(panel.getByRole('tab', { name: 'v1' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByRole('button', { name: 'Approve' })).toHaveCount(0);
});

test('U13-T02 second Escape closes the panel after the Treatment dialog', async ({ page }) => {
  await page.goto('/?fixture=script-panel-draft&source=live');
  const panel = page.getByRole('complementary', { name: 'Script panel' });
  await panel.getByRole('button', { name: 'Treatment' }).click({ timeout: 15_000 });
  await page.keyboard.press('Escape');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('U13-T03 Cancel in the duplicated draft returns to view mode on v2', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const node = page.getByTestId('script-node');
  await node.getByRole('button', { name: 'Duplicate as new version' }).click();
  const panel = page.getByRole('complementary', { name: 'Script panel' });
  await expect(panel.getByRole('button', { name: 'Save as new version' })).toBeVisible({ timeout: 15_000 });
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel.getByRole('tab', { name: 'v2' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByRole('textbox')).toHaveCount(0);
  for (const name of ['Approve', 'Edit', 'Paste new']) await expect(panel.getByRole('button', { name })).toBeVisible();
});

test('U13-T04 Enter on Duplicate moves focus into the "Edit script" textbox of the new draft', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const node = page.getByTestId('script-node');
  await node.getByRole('button', { name: 'Duplicate as new version' }).focus();
  await page.keyboard.press('Enter');
  const panel = page.getByRole('complementary', { name: 'Script panel' });
  await expect(panel.getByRole('textbox', { name: 'Edit script' })).toBeFocused({ timeout: 15_000 });
});
