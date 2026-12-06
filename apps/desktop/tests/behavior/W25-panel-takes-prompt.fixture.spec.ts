import { expect, test } from '@playwright/test';

// The shot details panel: Re-roll sends `card.generate`, Compare opens the take comparison, and a prompt is a small scrolling
// box with an icon button that previews it whole in a dialog (Prompt and Next prompt alike).
test.use({ viewport: { width: 3528, height: 1560 } });

const commands = (page: import('@playwright/test').Page) =>
  page.evaluate(() => ((window as unknown as { __kineFixtureCommands: { type: string }[] }).__kineFixtureCommands).filter((c) => !['shot.preflight', 'node.place'].includes(c.type)));

test('Re-roll sends one card.generate for a ready card', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await page.locator('.k-vcard--ready').first().click({ position: { x: 20, y: 10 } });
  const panel = page.getByRole('complementary', { name: 'Inspector' });
  const reroll = panel.getByRole('button', { name: 'Re-roll' });
  await expect(reroll).toBeEnabled();
  expect(await commands(page)).toEqual([]);
  await reroll.click();
  await expect.poll(async () => (await commands(page)).length).toBe(1);
  expect(await commands(page)).toMatchObject([{ type: 'card.generate' }]);
});

test('Compare is disabled with one take; with two it shows both and Accept selects the newest', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const panel = page.getByRole('complementary', { name: 'Inspector' });
  await page.locator('.k-vcard--empty').first().click({ position: { x: 20, y: 10 } });
  await expect(panel.getByRole('button', { name: 'Compare' })).toBeDisabled();

  await page.goto('/?fixture=compare-takes&source=live');
  const card = page.locator('[data-testid="generation-card"]:not(.k-vcard--waiting)').filter({ hasText: 'SH02' }).filter({ hasText: 'Ready' }).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click({ position: { x: 20, y: 10 } });
  const compare = panel.getByRole('button', { name: 'Compare' });
  await expect(compare).toBeEnabled();
  await compare.click();
  const dialog = page.getByRole('dialog', { name: 'Compare takes' });
  await expect(dialog.getByTestId('compare-pane')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Accept' }).click();
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string; payload: unknown }[] }).__kineFixtureCommands);
  expect(sent.find((c) => c.type === 'take.select')?.payload).toEqual({ takeId: '01JFX000000000000000009201' });
  await expect(dialog).toBeHidden();
});

test('a prompt is a small scrolling box; the icon button previews it in a dialog', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await page.locator('.k-vcard--ready').first().click({ position: { x: 20, y: 10 } });
  const panel = page.getByRole('complementary', { name: 'Inspector' });
  const box = panel.getByTestId('prompt-box').first();
  await expect(box).toBeVisible();
  expect((await box.boundingBox())!.height).toBeLessThanOrEqual(100);
  await expect(box).toHaveCSS('overflow-y', 'auto');
  const preview = panel.getByRole('button', { name: /^Preview/ }).first();
  await preview.click();
  const dialog = page.getByTestId('prompt-preview');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
