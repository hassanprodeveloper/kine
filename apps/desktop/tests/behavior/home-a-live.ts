// Helpers for the Home A behavior specs on the live screen (`?fixture=home-a-history&source=live`, stub engine).
import type { Page } from '@playwright/test';

export async function openHomeLive(page: Page, query = ''): Promise<void> {
  await page.goto(`/?fixture=home-a-history&source=live${query}`);
  await page.getByTestId('model-chip').waitFor();
}

type Sent = { type: string; payload: Record<string, unknown> }[];
/** The commands the stub engine recorded. */
export const sentCommands = (page: Page): Promise<Sent> => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Sent }).__kineFixtureCommands);
