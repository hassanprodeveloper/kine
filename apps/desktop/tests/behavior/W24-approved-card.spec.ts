import { expect, test } from '@playwright/test';

// W24 (S4-T09): an approved take is selected and its shot approved: the card reads Approved with its poster, the Shots footer
// counts "n of m approved", S02's SH02 is selected on the canvas, the generating card shows the fixed clock's "0:42", and
// showing all this created no take, attempt or job (C13).
type Win = { __kineFixtureCommands: unknown[] };

test.use({ viewport: { width: 3528, height: 1560 } }); // the canvas-full-pipeline artboard (SCREEN-MAP)

test('W24 live-seeded: approved cards, footer counts, selected SH02 and the fixed clock', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const approved = page.locator('[data-card-state="approved"]');
  await expect(approved.first()).toBeVisible();
  expect(await approved.count()).toBeGreaterThan(5);
  await expect(approved.first().locator('[data-part="poster"] img').first()).toBeVisible();

  await expect(page.getByTestId('shots-node').first().getByText('5 of 5 approved')).toBeVisible();

  await expect(page.locator('[data-card-state][data-selected="true"]', { hasText: 'SH02' })).toHaveCount(1);
  await expect(page.getByTestId('card-elapsed')).toHaveText('0:42');
  expect(await page.evaluate(() => ((window as unknown as Win).__kineFixtureCommands as { type: string }[]).filter((c) => !['shot.preflight', 'node.place'].includes(c.type)))).toEqual([]);
});
