import { expect, test, type Page } from '@playwright/test';

// S7-T02 audit (Build amendment 6): names, states and dialog focus on the live setup, Providers and Skills screens.
test.use({ viewport: { width: 1440, height: 900 } });
const open = async (page: Page, screen: string) => {
  await page.goto(`/?fixture=${screen}&source=live`);
  await page.waitForLoadState('networkidle');
};

test('stepper marks exactly one current step (SetupFrame.tsx:48)', async ({ page }) => {
  await open(page, 'setup-a3-providers');
  await expect(page.locator('[aria-current="step"]')).toHaveCount(1);
});

test('every k-setup row reads its state as a word (PV1)', async ({ page }) => {
  await open(page, 'providers-list');
  const rows = page.locator('[data-provider-row]');
  expect(await rows.count()).toBeGreaterThan(0);
  for (let i = 0; i < (await rows.count()); i++) {
    const label = (await rows.nth(i).getAttribute('aria-label')) ?? '';
    expect(label, `row ${i}`).toMatch(/: (Connected|Paused|Rejected|Not connected)$/);
  }
});

test('key field and model switches have labels', async ({ page }) => {
  await open(page, 'providers-list');
  for (const input of await page.locator('input[type="password"], input[type="text"]').all()) {
    const name = await input.evaluate((el) => (el as HTMLInputElement).labels?.[0]?.textContent ?? el.getAttribute('aria-label') ?? '');
    expect(name.trim()).not.toBe('');
  }
  const sw = page.getByRole('switch');
  for (let i = 0; i < (await sw.count()); i++) expect(((await sw.nth(i).getAttribute('aria-label')) ?? '').trim()).not.toBe('');
});

for (const screen of ['canvas-full-pipeline', 'canvas-app-view', 'home-a-history', 'home-a-empty', 'setup-a3-providers', 'providers-list', 'skills-list-editor']) {
  test(`icon-only buttons on ${screen} have an aria-label`, async ({ page }) => {
    await open(page, screen);
    const bad = await page.evaluate(() =>
      [...document.querySelectorAll('button, [role="button"]')]
        .filter((b) => (b.textContent ?? '').trim() === '' && !b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby'))
        .map((b) => b.outerHTML.slice(0, 80)),
    );
    expect(bad).toEqual([]);
  });
}

const dialogFocus = async (page: Page, openerName: string, dialogName: string) => {
  const opener = page.getByRole('button', { name: openerName, exact: true }).first();
  await opener.focus();
  await opener.click();
  // A confirm may be a dialog or an alertdialog (U4-T03, U4-T04).
  const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `${dialogName} Tab ${i}`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
};

test('G1 Remove key dialog: focus in, Tab stays inside, Esc returns focus', async ({ page }) => {
  await open(page, 'providers-list');
  await dialogFocus(page, 'Remove key', 'remove-key');
});
test('G1 Add provider dialog: focus in, Tab stays inside, Esc returns focus', async ({ page }) => {
  await open(page, 'providers-list');
  await dialogFocus(page, 'Add provider', 'add-provider');
});
test('G1 Delete skill dialog: focus in, Tab stays inside, Esc returns focus', async ({ page }) => {
  await open(page, 'skills-list-editor');
  await page.locator('[data-skill-row="Seedance prompt style"]').click();
  await dialogFocus(page, 'Delete', 'delete-skill');
});
