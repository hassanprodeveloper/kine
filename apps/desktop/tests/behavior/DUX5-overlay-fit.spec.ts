import { expect, test } from '@playwright/test';
import { openMenu } from './helpers/kit';

// DUX5: every overlay fits the window at 1100 by 700; a long body scrolls while header and actions stay visible.
test.use({ viewport: { width: 1100, height: 700 } });
const TITLEBAR = 44;

test('DUX5 the Long notes dialog fits below the title bar and its body scrolls', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  await page.getByRole('button', { name: 'Long notes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Long notes' });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(TITLEBAR);
  expect(box.y + box.height).toBeLessThanOrEqual(700);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1100);
  const scrolls = await dialog.locator('.kit-DialogBody').evaluate((b) => b.scrollHeight > b.clientHeight);
  expect(scrolls).toBe(true);
  await expect(dialog.getByRole('heading', { name: 'Long notes' })).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Done' })).toBeInViewport();
});

test('DUX5 the Select popover and the Menu fit the viewport', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  const menu = await openMenu(page, page.getByRole('button', { name: 'Actions' }), 'Actions');
  let box = (await menu.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(700);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Model/ }).click();
  const list = page.getByRole('listbox', { name: 'Model' });
  await expect(list).toBeVisible();
  box = (await list.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(700);
  expect(box.x + box.width).toBeLessThanOrEqual(1100);
});

test('DUX5/DUX6 Escape closes the inner Menu first, then the dialog, and focus returns to the opener', async ({ page }) => {
  await page.goto('/?fixture=ui-kit-spike');
  const opener = page.getByRole('button', { name: 'Rename shot' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Rename shot' });
  const menu = await openMenu(page, dialog.getByRole('button', { name: 'Shot actions' }), 'Shot actions');
  const mbox = (await menu.boundingBox())!;
  const dbox = (await dialog.boundingBox())!;
  expect(mbox.y).toBeGreaterThanOrEqual(0);
  expect(dbox.y).toBeGreaterThanOrEqual(TITLEBAR);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});
