import { expect, test, type Page } from '@playwright/test';

// M5 on the kit: with prefers-reduced-motion: reduce, no element has a transition or an animation, overlays open.
const motionless = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('*'))
      .filter((el) => {
        const cs = getComputedStyle(el);
        return cs.animationName.split(',').some((n) => n.trim() !== 'none') || cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0);
      })
      .map((el) => String(el.className)),
  );

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?fixture=ui-kit-spike');
});

test('M5 kit: idle page has no transition or animation', async ({ page }) => {
  expect(await motionless(page)).toEqual([]);
});

test('M5 kit: Menu, Select, Tooltip and Modal open without transition or animation', async ({ page }) => {
  await page.getByRole('button', { name: 'Actions' }).click();
  await page.getByRole('menu', { name: 'Actions' }).waitFor();
  expect(await motionless(page)).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /Model/ }).click();
  await page.getByRole('listbox', { name: 'Model' }).waitFor();
  expect(await motionless(page)).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'More options' }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await page.getByRole('tooltip').waitFor();
  expect(await motionless(page)).toEqual([]);

  await page.getByRole('button', { name: 'Open dialog' }).click();
  await page.getByRole('dialog').waitFor();
  expect(await motionless(page)).toEqual([]);
});
