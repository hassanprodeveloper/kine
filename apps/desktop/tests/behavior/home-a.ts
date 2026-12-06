// Shared helpers for the Home A behavior specs (fixtures home-a-history and home-a-empty).
import type { Locator, Page } from '@playwright/test';

export async function openHomeA(page: Page, query = ''): Promise<void> {
  await page.goto(`/?fixture=home-a-history${query}`);
  await page.getByTestId('model-chip').waitFor();
}

/** A design token resolved to the computed rgb() string the browser reports for it. */
export async function tokenColor(page: Page, token: string): Promise<string> {
  return page.evaluate((t) => {
    const el = document.createElement('div');
    el.style.color = `var(${t})`;
    document.body.appendChild(el);
    const c = getComputedStyle(el).color;
    el.remove();
    return c;
  }, token);
}

export const card = (page: Page, state: string): Locator => page.locator(`[data-testid="gen-card"][data-state="${state}"]`);
export const refTag = (page: Page, id: string): Locator => page.locator(`[data-ref="${id}"] [data-testid="ref-tag"]`);
export const menuItems = (page: Page, name: string): Locator => page.getByRole('menu', { name }).getByRole('menuitem');
