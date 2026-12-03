import { expect, test, type Page } from '@playwright/test';

// DL-86 (3) (headless, live-seeded `elements-maya`): the Details tab shows "Inferred from the script" under the inferred look and
// personality; editing a field removes its hint; Save fields sends `subject.update`.
test.use({ viewport: { width: 1480, height: 1700 } });

const panel = (page: Page) => page.getByRole('complementary', { name: 'Element details' });

async function openDetails(page: Page): Promise<void> {
  await page.goto('/?fixture=elements-maya&source=live');
  await expect(page.getByTestId('elements-node')).toBeAttached({ timeout: 15_000 });
  await page.getByTestId('elements-node').getByTestId('element-card').filter({ hasText: 'Maya' }).click();
  await panel(page).getByRole('button', { name: 'Details' }).click();
}

test('DL86 inferred fields show the hint; editing one removes it and Save fields sends subject.update', async ({ page }) => {
  await openDetails(page);
  await expect(panel(page).getByText('Inferred from the script')).toHaveCount(2);
  await expect(panel(page).getByTestId('inferred-look')).toBeVisible();
  await expect(panel(page).getByTestId('inferred-personality')).toBeVisible();
  const look = panel(page).getByTestId('subject-fields').locator('label', { hasText: 'Look' }).locator('input');
  await look.fill('Faded green parka');
  await expect(panel(page).getByTestId('inferred-look')).toHaveCount(0);
  await expect(panel(page).getByTestId('inferred-personality')).toBeVisible();
  await panel(page).getByRole('button', { name: 'Save fields' }).click();
  const sent = await page.evaluate(() => (window as unknown as { __kineFixtureCommands: { type: string; payload: Record<string, unknown> }[] }).__kineFixtureCommands);
  expect(sent.find((c) => c.type === 'subject.update')?.payload).toMatchObject({ fields: { look: 'Faded green parka' } });
});

test('DL86 empty fields are editable inputs', async ({ page }) => {
  await openDetails(page);
  await panel(page).getByTestId('subject-fields').locator('label', { hasText: 'Age range' }).locator('input').fill('40s');
  await expect(panel(page).getByRole('button', { name: 'Save fields' })).toBeEnabled();
});
