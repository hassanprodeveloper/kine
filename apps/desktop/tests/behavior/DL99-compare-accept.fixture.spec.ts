import { expect, test } from '@playwright/test';

// DL-99 (5) UI on the live-seeded `report-issue` fixture: the ready video take has a revised child take. Compare shows both,
// seeking one player moves the other, Accept sends take.select with the child, Restore on the parent sends it with the parent.
type Sent = { type: string; payload: unknown }[];
test.use({ viewport: { width: 3528, height: 1560 } });

async function openOverlay(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/?fixture=compare-takes&source=live');
  const card = page.locator('[data-testid="generation-card"][data-state="ready"]').filter({ hasText: 'SH02' }).filter({ hasNot: page.getByTestId('card-badge') }).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Report issue' }).click();
  await expect(page.getByTestId('take-overlay')).toBeVisible();
}
const sent = (page: import('@playwright/test').Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

const CHILD = '01JFX000000000000000009201';
// The seed's video take (REVISED_VIDEO_TAKE_ID's parent): the shot SH02 take 1.
const PARENT = '01JFX000000000000000001063';

test('DL99 compare shows both takes, the players stay in sync and Accept selects the child', async ({ page }) => {
  await openOverlay(page);
  await page.getByRole('button', { name: 'Compare with Take 1' }).click();
  const compare = page.getByTestId('take-compare');
  await expect(compare).toBeVisible();
  await expect(compare.getByText('v2 (new)')).toBeVisible();
  await expect(compare.getByText('v1 (current)')).toBeVisible();
  const a = compare.locator('video').nth(0);
  const b = compare.locator('video').nth(1);
  await a.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 3;
    v.dispatchEvent(new Event('seeked'));
  });
  expect(await b.evaluate((v: HTMLVideoElement) => v.currentTime)).toBe(3);
  await expect(compare.getByRole('slider', { name: 'Seek' })).toHaveCount(2);
  await compare.getByRole('button', { name: 'Accept' }).click();
  expect((await sent(page)).find((c) => c.type === 'take.select')?.payload).toEqual({ takeId: CHILD });
  await expect(compare).toBeHidden();
});

test('DL99 Restore on the parent sends take.select with the parent', async ({ page }) => {
  await openOverlay(page);
  const row = page.getByTestId('take-strip').getByRole('row', { name: /Take 1/ });
  await row.click();
  await expect(row).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Restore' }).click();
  const select = (await sent(page)).find((c) => c.type === 'take.select');
  expect(select?.payload).toEqual({ takeId: PARENT });
});
