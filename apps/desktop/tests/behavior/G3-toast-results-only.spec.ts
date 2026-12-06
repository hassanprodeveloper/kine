import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// G3: toasts confirm results only; never carry an error that needs a decision.
test('G3 the toast API takes a title, an optional line and an optional action, with no error or tone field', () => {
  const src = fs.readFileSync(path.resolve('src/renderer/ui/Toast.tsx'), 'utf8');
  const spec = /export interface ToastSpec \{([^}]*)\}/.exec(src)?.[1] ?? '';
  const fields = [...spec.matchAll(/^\s*(\w+)\??:/gm)].map((m) => m[1]);
  expect(fields).toEqual(['title', 'text', 'action']);
  const action = /export interface ToastAction \{([^}]*)\}/.exec(src)?.[1] ?? '';
  expect([...action.matchAll(/^\s*(\w+)\??:/gm)].map((m) => m[1])).toEqual(['label', 'onAction']);
});

test('G3 rendered toasts carry no tone or variant and sit bottom-right', async ({ page }) => {
  await page.goto('/?fixture=ui-toast');
  const toasts = page.locator('[data-shell="toasts"]').getByRole('status');
  await expect(toasts).toHaveCount(2);
  await expect(toasts.getByText('Drafts ready for review')).toBeVisible();
  await expect(toasts.getByText('Take deleted')).toBeVisible();
  const classes = await page.locator('[data-shell="toasts"] *').evaluateAll((els) => els.flatMap((e) => [...e.classList]));
  expect(classes.filter((c) => /--(danger|warning|success|error)\b/.test(c))).toEqual([]);
  await expect(page.locator('[data-shell="toasts"] [role="alert"]')).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  const vp = page.viewportSize();
  const box = await toasts.last().boundingBox();
  const bar = await page.locator('[data-shell="statusbar"]').boundingBox();
  expect(box && vp && bar).toBeTruthy();
  if (box && vp && bar) {
    expect(box.x + box.width).toBeGreaterThan(vp.width - 40);
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
    expect(box.y).toBeGreaterThan(vp.height / 2);
  }
});
