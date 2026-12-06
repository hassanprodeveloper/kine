import { expect, test } from '@playwright/test';

// G9: failure copy names the provider and the reason, then the next step (provider rows O5, PV3, PV7).
test.use({ viewport: { width: 1440, height: 900 } });

test('G9 a rejected provider row names the provider and the next step', async ({ page }) => {
  await page.goto('/?fixture=providers-list&source=live');
  await page.waitForLoadState('networkidle');
  const bad = page.locator('[data-provider-row][data-row-state="rejected"]').getByTestId('provider-sub');
  const n = await bad.count();
  for (let i = 0; i < n; i++) {
    const text = (await bad.nth(i).textContent()) ?? '';
    expect(text).toMatch(/^Key rejected by \S.*\. Paste it again\.$/);
  }
});

test('G9 a paused provider row gives the reason and the waiting jobs', async ({ page }) => {
  await page.goto('/?fixture=providers-list&source=live');
  await page.waitForLoadState('networkidle');
  const paused = page.locator('[data-provider-row][data-row-state="paused"]').getByTestId('provider-sub');
  for (let i = 0; i < (await paused.count()); i++) expect((await paused.nth(i).textContent()) ?? '').toMatch(/^(Out of credits|Paused)\. \d+ jobs? (is|are) waiting\.$/);
});

test('G9 every visible error or alert on the live screens names something to do next', async ({ page }) => {
  for (const s of ['providers-list', 'providers-add-dialog', 'setup-a3-providers', 'home-a-history']) {
    await page.goto(`/?fixture=${s}&source=live`);
    await page.waitForLoadState('networkidle');
    const texts = await page.locator('.react-aria-FieldError, [role="alert"], [data-testid="gen-error"]').allTextContents();
    for (const t of texts.filter((x) => x.trim() !== '' && !x.startsWith('fixture stub:'))) expect(t.trim(), `${s}: ${t}`).toMatch(/\b(again|retry|try|check|paste|create|wait|resume|add|reconnect)\b/i);
  }
});
