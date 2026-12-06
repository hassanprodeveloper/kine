import { expect, test } from '@playwright/test';

// SA2-T02 (DL-131 (3)) on the live-seeded `shot-fix-issues` fixture (SH03 of S02: two lint issues and a stale chain):
// Fix on one issue sends shot.fixIssues, the issue leaves the list and Next prompt's lint, Undo restores it; Fix all fixes both
// in one press; the stale chain has Regenerate and Dismiss and no Fix; a refused fix shows the alert.
test.use({ viewport: { width: 3528, height: 1560 } });

type Sent = { type: string; payload: { issues?: { message: string }[] } }[];
const sent = (page: import('@playwright/test').Page): Promise<Sent> =>
  page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
const COOL = '"cool" is vague; say what is seen.';
const NICE = '"nice" is vague; say what is seen.';

async function open(page: import('@playwright/test').Page, fixture: string) {
  await page.goto(`/?fixture=${fixture}&source=live`);
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.getByText(COOL).first()).toBeVisible({ timeout: 15_000 });
  return inspector;
}

test('SA2 Fix removes the issue from the list and Next prompt, and Undo restores it', async ({ page }) => {
  const inspector = await open(page, 'shot-fix-issues');
  const issues = inspector.getByTestId('shot-issues');
  await expect(inspector.getByText(COOL)).toHaveCount(2);
  await issues.getByRole('listitem').filter({ hasText: COOL }).getByRole('button', { name: 'Fix' }).click();
  await expect(inspector.getByText(COOL)).toHaveCount(0);
  await expect(inspector.getByText(NICE)).toHaveCount(2);
  await expect(page.getByText('Fixed 1 issue')).toBeVisible();
  expect((await sent(page)).find((c) => c.type === 'shot.fixIssues')!.payload.issues).toEqual([{ source: 'lint', code: 'vague_word', message: COOL }]);
  await page.getByRole('button', { name: 'Undo' }).filter({ hasText: 'Undo' }).click();
  await expect(inspector.getByText(COOL)).toHaveCount(2);
});

test('SA2 Fix all with Claude fixes both lint issues in one press', async ({ page }) => {
  const inspector = await open(page, 'shot-fix-issues');
  await inspector.getByRole('button', { name: 'Fix all with Claude' }).click();
  await expect(page.getByText('Fixed 2 issues')).toBeVisible();
  await expect(inspector.getByText(COOL)).toHaveCount(0);
  await expect(inspector.getByText(NICE)).toHaveCount(0);
  expect((await sent(page)).filter((c) => c.type === 'shot.fixIssues')).toHaveLength(1);
});

test('SA2 the stale chain has Regenerate and Dismiss and no Fix', async ({ page }) => {
  const inspector = await open(page, 'shot-fix-issues');
  const stale = inspector.getByTestId('issue-stale');
  await expect(stale.getByRole('button', { name: 'Regenerate' })).toBeVisible();
  await expect(stale.getByRole('button', { name: 'Dismiss' })).toBeVisible();
  await expect(stale.getByRole('button', { name: 'Fix' })).toHaveCount(0);
});

test('SA2 a refused fix shows the alert', async ({ page }) => {
  const inspector = await open(page, 'shot-fix-issues-fails');
  await inspector.getByRole('button', { name: 'Fix all with Claude' }).click();
  await expect(inspector.getByRole('alert')).toHaveText('Claude could not fix these issues.');
  await expect(inspector.getByText(COOL)).toHaveCount(2);
});
