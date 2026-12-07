import { expect, test } from '@playwright/test';

// C13: rendering, selecting and opening a node or a card starts nothing. The live fixture records every command in
// `__kineFixtureCommands` (it acknowledges them with null); the list stays empty until the user presses a control.

const commands = (page: import('@playwright/test').Page) => page.evaluate(() => ((window as unknown as { __kineFixtureCommands: { type: string }[] }).__kineFixtureCommands).filter((c) => !['shot.preflight', 'node.place'].includes(c.type)));

test('C13 live-seeded: rendering, selecting and opening nodes and cards sends no command', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const cards = page.getByTestId('generation-card');
  await expect(cards).toHaveCount(13);
  expect(await commands(page)).toEqual([]);

  // Select a node, then a card (a click that is not on one of its buttons), then open a ready card (double click).
  await page.getByTestId('shots-node').nth(1).locator('[data-part="head"]').click();
  await cards.nth(6).click({ position: { x: 20, y: 10 } });
  await cards.nth(5).dblclick({ position: { x: 20, y: 10 } });
  await cards.nth(8).focus();
  await page.keyboard.press('Enter');
  expect(await commands(page)).toEqual([]);
});

test('C13 live-seeded: only pressing Generate in the details panel sends a command, and exactly one', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const empty = page.locator('[data-card-state="empty"]');
  await expect(empty).toHaveCount(1);
  // DL-131: the card has no Generate button; selecting it opens the panel, which starts nothing.
  await expect(empty.getByRole('button', { name: 'Generate', exact: true })).toHaveCount(0);
  await empty.click({ position: { x: 20, y: 10 } });
  const generate = page.getByRole('complementary', { name: 'Inspector' }).getByRole('button', { name: 'Generate', exact: true });
  await expect(generate).toBeVisible();
  expect(await commands(page)).toEqual([]);
  await generate.click();
  await expect.poll(async () => (await commands(page)).length).toBe(1);
  expect(await commands(page)).toMatchObject([{ type: 'card.generate' }]);
});
