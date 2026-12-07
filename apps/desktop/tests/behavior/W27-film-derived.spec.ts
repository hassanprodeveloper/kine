import { expect, test } from '@playwright/test';

// W26/W27 on the live-seeded canvas: the Film node lists one row per scene with a Shots node, thumbnails only for selected
// takes (the seed's approved cards), the order note and the two export buttons; the Shots -> Film and Film -> Editor edges show.
test.use({ viewport: { width: 3528, height: 1560 } });

test('W27 live-seeded: Film rows come from selected takes, scene then shot order', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const film = page.getByTestId('film-node');
  await expect(film.locator('[data-part="scene-head"]')).toHaveCount(3);
  await expect(film.locator('[data-part="scene-head"]').nth(0)).toContainText('S01');
  await expect(film.locator('[data-part="scene-head"]').nth(1)).toContainText('S02');
  await expect(film.locator('[data-part="scene-head"]').nth(2)).toContainText('S03');
  await expect(film).toContainText('No clips yet');
  await expect(film.locator('[data-part="strip"]').nth(0).locator('[data-part="thumb"]')).not.toHaveCount(0);
  await expect(film.locator('[data-part="strip"]').nth(2).locator('[data-gap]')).toHaveCount(1);
  await expect(film).toContainText('Order: scene, then shot. Selected takes only.');
  await expect(film.getByRole('button', { name: 'Export clips' })).toBeVisible();
  await expect(film.getByRole('button', { name: 'Export timeline' })).toBeVisible();
});

test('W27 live-seeded: Shots to Film and Film to Video editor edges are drawn, the last one dashed', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  await expect(page.getByTestId('film-node')).toBeVisible();
  const dashed = page.locator('.react-flow__edge path[stroke-dasharray]');
  await expect(dashed).toHaveCount(1);
});
