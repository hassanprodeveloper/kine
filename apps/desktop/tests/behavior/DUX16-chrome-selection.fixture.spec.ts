import { expect, test, type Locator, type Page } from '@playwright/test';

// DUX16 (F2): chrome text is not selectable; content text stays selectable.
const userSelect = (l: Locator) => l.first().evaluate((el) => getComputedStyle(el).userSelect);

async function selectedAfterTripleClick(page: Page, l: Locator): Promise<string> {
  await l.first().click({ clickCount: 3 });
  return page.evaluate(() => window.getSelection()?.toString() ?? '');
}

test('DUX16 home: heading, sidebar option and title-bar tab are not selectable; the Prompt is', async ({ page }) => {
  await page.goto('/?fixture=home-a-history&source=live');
  const prompt = page.getByRole('textbox', { name: 'Prompt' });
  await expect(prompt).toBeVisible({ timeout: 15_000 });
  expect(await userSelect(page.locator('h1, h2, h3, h4, h5, h6, label').first())).toBe('none');
  expect(await userSelect(page.locator('[data-shell="sidebar"]').getByRole('option').first())).toBe('none');
  expect(await userSelect(page.locator('[data-shell="titlebar"]').getByRole('tab').first())).toBe('none');
  await prompt.fill('a quiet street at dawn');
  expect(await userSelect(prompt)).toBe('text');
  expect(await selectedAfterTripleClick(page, prompt)).toContain('a quiet street at dawn');
});

test('DUX16 canvas: a node title is not selectable; the script preview is', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const title = page.locator('[data-part="title"]').first();
  await expect(title).toBeAttached({ timeout: 15_000 });
  expect(await userSelect(title)).toBe('none');
  const preview = page.getByTestId('script-preview');
  await expect(preview).toBeAttached();
  expect(await userSelect(preview)).not.toBe('none');
});

test('DUX16 settings: a field and section text are selectable', async ({ page }) => {
  await page.goto('/?fixture=settings-page&source=live');
  await page.locator('[data-shell="sidebar"]').getByRole('option', { name: 'Settings' }).click();
  const storage = page.locator('[data-settings-section="storage"]');
  await expect(storage).toContainText('/Users/hassan/Kine');
  expect(await userSelect(storage.getByText('/Users/hassan/Kine').first())).not.toBe('none');
  // A-U10-T10-1: the Settings page draws no `textbox`; the only text field on it is the sidebar's Search (role searchbox).
  const field = page.getByRole('textbox').or(page.getByRole('searchbox')).first();
  await expect(field).toBeVisible();
  expect(await userSelect(field)).not.toBe('none');
});
