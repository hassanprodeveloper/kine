import { expect, test, type Page } from '@playwright/test';

// C5 on the live-seeded canvas-full-pipeline (S2-T14): pressing Generate videos on a scene that already has its Shots node
// sends nothing and pans to that node and selects it. The viewport is read relative to the opening view, never a typed value.
test.use({ viewport: { width: 1440, height: 1640 } });

const transform = (page: Page): Promise<string> => page.locator('.react-flow__viewport').evaluate((el) => (el as HTMLElement).style.transform);

test('C5 live-seeded: a second press focuses the existing Shots node and sends no command', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const rows = page.getByTestId('scenes-node').getByTestId('scene-row');
  await expect(rows.first()).toBeVisible();
  const opening = await transform(page);
  // S01 has its Shots node: its row opens the panel, whose Generate videos is the second press.
  await rows.first().click();
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  await panel.getByRole('button', { name: 'Generate videos' }).click();
  await expect.poll(() => transform(page)).not.toBe(opening);
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(1);
  await expect(page.locator('.react-flow__node.selected').getByTestId('shots-node')).toHaveCount(1);
  expect(await page.evaluate(() => (window as unknown as { __kineFixtureCommands: unknown[] }).__kineFixtureCommands)).toEqual([]);
});
