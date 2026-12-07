import { expect, test } from '@playwright/test';

// DUX19 (A-U9-4): a request-driven wait shows no "Loading" text under 200 ms; the fixture stub answers sooner.
test('DUX19: Style and Credits open without any Loading text and show their content', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __loading: string[] };
    w.__loading = [];
    const note = (n: Node): void => {
      if (n.nodeType === 3) {
        if (!['STYLE', 'SCRIPT'].includes(n.parentElement?.tagName ?? '') && (n.textContent ?? '').includes('Loading')) w.__loading.push(n.textContent ?? '');
        return;
      }
      n.childNodes.forEach(note);
    };
    new MutationObserver((records) => {
      for (const r of records) {
        r.addedNodes.forEach(note);
        if (r.type === 'characterData') note(r.target);
      }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.goto('/?fixture=canvas-film-settings&source=live');
  const film = page.getByTestId('film-settings-node');
  await film.getByRole('button', { name: /^Style/ }).first().click();
  const style = page.getByRole('dialog', { name: 'Style' });
  await expect(style).toBeVisible();
  await expect(style.getByLabel('Lens')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(style).toBeHidden();
  await film.getByRole('button', { name: /^Credits/ }).first().click();
  const credits = page.getByRole('dialog', { name: 'Credits and rights' });
  await expect(credits).toBeVisible();
  await expect(credits.getByRole('button', { name: 'Add entry' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __loading: string[] }).__loading)).toEqual([]);
});
