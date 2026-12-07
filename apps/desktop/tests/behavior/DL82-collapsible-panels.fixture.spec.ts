import { expect, test, type Page } from '@playwright/test';

// DL-82 (live-seeded fixture): the Outline aside and the right slot collapse by title-bar button and by key.
async function ready(page: Page): Promise<void> {
  await page.goto('/?fixture=canvas-app-view&source=live');
  await expect(page.locator('.react-flow__node').first()).toBeAttached({ timeout: 15_000 });
}

const canvasWidth = async (page: Page): Promise<number> => (await page.locator('.react-flow').boundingBox())!.width;

test('the outline collapses by button and by key and the canvas widens', async ({ page }) => {
  await ready(page);
  const outline = page.getByRole('complementary', { name: 'Outline' });
  await expect(outline).toBeVisible();
  const w0 = await canvasWidth(page);
  await page.getByRole('button', { name: 'Hide outline' }).click();
  await expect(outline).toHaveCount(0);
  await expect.poll(() => canvasWidth(page)).toBeGreaterThan(w0);
  await page.getByRole('button', { name: 'Show outline' }).click();
  await expect(outline).toBeVisible();
  await page.keyboard.press('Control+b');
  await expect(outline).toHaveCount(0);
  await page.keyboard.press('Control+b');
  await expect(outline).toBeVisible();
});

test('the right panel collapses, stays closed on a new selection and returns on toggle', async ({ page }) => {
  await ready(page);
  const panel = page.getByRole('complementary', { name: 'Inspector' });
  await expect(panel).toBeVisible();
  const w0 = await canvasWidth(page);
  await page.getByRole('button', { name: 'Hide panel' }).click();
  await expect(panel).toHaveCount(0);
  await expect.poll(() => canvasWidth(page)).toBeGreaterThan(w0);
  // select another node while collapsed
  await page.locator('.react-flow__node-script').evaluate((el) => (el as HTMLElement).click());
  await expect(panel).toHaveCount(0);
  await page.keyboard.press('Control+Alt+b');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Control+Alt+b');
  await expect(panel).toHaveCount(0);
  await page.getByRole('button', { name: 'Show panel' }).click();
  await expect(panel).toBeVisible();
});
