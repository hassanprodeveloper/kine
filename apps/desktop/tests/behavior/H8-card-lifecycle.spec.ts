import { expect, test } from '@playwright/test';
import { card, openHomeA } from './home-a';
import { openHomeLive } from './home-a-live';

// H8: every lifecycle state draws its badge and copy from home-spec.html; a new card appears in place at the top.
const STATES: [string, string][] = [
  ['refining', 'Refining prompt'],
  ['submitting', 'Submitting'],
  ['waiting', 'Waiting'],
  ['generating', 'Generating'],
  ['ready', 'Ready'],
  ['failed', 'Failed'],
  ['paused', 'Paused'],
  ['unknown', 'Unknown'],
];

test('H8 each state shows its badge label', async ({ page }) => {
  await openHomeA(page);
  for (const [state, label] of STATES) await expect(card(page, state).first().getByTestId('gen-badge')).toContainText(label);
});

test('H8 live-seeded: the states the history row carries show their badge label', async ({ page }) => {
  await openHomeLive(page);
  for (const [state, label] of STATES.filter(([s]) => s !== 'refining')) await expect(card(page, state).first().getByTestId('gen-badge')).toContainText(label);
});

test('H8 a sent generation adds a card at the top without replacing the others', async ({ page }) => {
  await openHomeA(page);
  const before = await page.getByTestId('gen-card').count();
  const firstPrompt = await page.getByTestId('gen-card').first().getByTestId('gen-prompt').innerText();
  await page.getByRole('button', { name: 'Generate video' }).click();
  await expect(page.getByTestId('gen-card')).toHaveCount(before + 1);
  await expect(page.getByTestId('gen-card').nth(1).getByTestId('gen-prompt')).toHaveText(firstPrompt);
});
