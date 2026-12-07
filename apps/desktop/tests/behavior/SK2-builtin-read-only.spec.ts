import { expect, test } from '@playwright/test';

// SK2 (list part) on the live-seeded Skills page (S6-T15): the heading and its subline, Import and New skill, the All / Built-in / Yours
// filter, one row per skill with a Built-in (lock) or Yours badge, newest first, and no "Used for" badge (DL-68 (2)).
test.use({ viewport: { width: 1440, height: 900 } });

test('SK2 list: five rows in order, badges, filter, no Used for badge', async ({ page }) => {
  await page.goto('/?fixture=skills-list-editor&source=live');
  await expect(page.getByText('Reusable instructions Claude Code follows when you pick them for a step.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New skill' })).toBeVisible();
  const rows = page.locator('[data-skill-row]');
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toHaveAttribute('data-skill-row', 'Cinematic shot prompts');
  await expect(rows.first()).toContainText('Built-in');
  await expect(rows.nth(1)).toContainText('Yours');
  await expect(page.getByText('Prompt rewrite')).toHaveCount(0);
  await expect(page.getByText('Sheet prompts')).toHaveCount(0);

  await page.getByRole('radio', { name: 'Built-in', exact: true }).click();
  await expect(rows).toHaveCount(3);
  await page.getByRole('radio', { name: 'Yours', exact: true }).click();
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole('radio', { name: 'Yours', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'All', exact: true }).click();
  await expect(rows).toHaveCount(5);
  await rows.nth(1).click();
  await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true');
});

test('SK2 first tab is labelled Skills with no close control; status bar reads the seeded rows', async ({ page }) => {
  await page.goto('/?fixture=skills-list-editor&source=live');
  await expect(page.getByRole('tab')).toHaveText(['Skills']);
  await expect(page.getByRole('button', { name: /^Close/ })).toHaveCount(0);
  const bar = page.locator('[data-shell="statusbar"]');
  for (const t of ['Claude Code', 'BytePlus', 'Kling: paused', '412 GB free', '2 generations running']) await expect(bar).toContainText(t);
});
