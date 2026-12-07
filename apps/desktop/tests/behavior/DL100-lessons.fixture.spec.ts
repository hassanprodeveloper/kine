import { expect, test } from '@playwright/test';

// DL-100 (8.5) UI on the live-seeded `report-issue` fixture: Approve sends lesson.approve, the enable switch sends
// lesson.setEnabled, and the take overlay lists the lesson its run was given.
type Sent = { type: string; payload: unknown }[];
test.use({ viewport: { width: 3528, height: 1560 } });
const sent = (page: import('@playwright/test').Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);

test('DL100 the Film node Lessons dialog approves a suggestion and switches an approved lesson off', async ({ page }) => {
  await page.goto('/?fixture=report-issue&source=live');
  const film = page.getByTestId('film-settings-node');
  await expect(film.getByRole('button', { name: 'Lessons (1)' })).toBeVisible({ timeout: 15_000 });
  await film.getByRole('button', { name: 'Lessons (1)' }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Lessons' });
  await expect(dialog.getByTestId('suggested-lesson')).toHaveCount(1);
  await expect(dialog.getByTestId('lesson-row')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Approve' }).click();
  // The kit Switch's input is visually hidden under its track: drive it by keyboard.
  const sw = dialog.getByRole('switch', { name: /Jacket|jacket/ });
  await sw.focus();
  await sw.press('Space');
  const commands = await sent(page);
  expect(commands).toContainEqual({ type: 'lesson.approve', payload: { lessonId: '01JFX000000000000000009301' }, stream: expect.any(String) });
  expect(commands.find((c) => c.type === 'lesson.setEnabled')?.payload).toEqual({ lessonId: '01JFX000000000000000009302', enabled: false });
});

test('DL100 the take overlay lists the lesson its run was given', async ({ page }) => {
  await page.goto('/?fixture=report-issue&source=live');
  const card = page.locator('[data-testid="generation-card"][data-state="ready"]').filter({ hasText: 'SH02' }).filter({ hasNot: page.getByTestId('card-badge') }).first();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Report issue' }).click();
  const used = page.getByTestId('lessons-used');
  await expect(used).toContainText("Keep Ali's jacket the same color in every shot.");
});
