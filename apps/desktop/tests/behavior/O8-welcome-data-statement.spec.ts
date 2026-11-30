import { expect, test } from '@playwright/test';

// O8 on the live-seeded Welcome (S6-T10): it states what stays on this computer, what goes to providers and what goes to Anthropic.
test('O8 Welcome states the three data destinations as drawn', async ({ page }) => {
  await page.goto('/?fixture=setup-a1-welcome&source=live');
  const facts = page.locator('.k-fact');
  await expect(facts).toHaveCount(3);
  await expect(facts.nth(0)).toContainText('Stays on this computer');
  await expect(facts.nth(0)).toContainText('Projects, generated media and your keys are saved here.');
  await expect(facts.nth(1)).toContainText('Sent to providers');
  await expect(facts.nth(1)).toContainText('Prompts and references go to the provider you choose, only when you press Generate.');
  await expect(facts.nth(2)).toContainText('Sent to Anthropic');
  await expect(facts.nth(2)).toContainText('Script and scene text go to Claude through Claude Code when you ask it to draft.');
});
