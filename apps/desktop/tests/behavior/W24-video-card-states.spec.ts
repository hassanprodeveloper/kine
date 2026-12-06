import { expect, test } from '@playwright/test';

// W24: the video card in every state, drawn as reference/canvas-node-spec.html "Video card: every state".
// The static fixture is the specimen row; the live-seeded canvas shows the same cards from rows (S2-T15).

// The reference's glyph (`M20 11a8 8 0 1 0-2 6`, `M20 5v6h-6`) is the `refresh` icon key; lucide draws it as `lucide-refresh-cw`.
const REFRESH = 'svg.lucide-refresh-cw';

test('W24 static specimen: every state, its badge, its line and the single refresh glyph on unknown', async ({ page }) => {
  await page.goto('/?fixture=canvas-node-spec');
  const card = (state: string) => page.locator(`.k-vcard--${state}`).first();
  const badges: Record<string, string> = {
    preparing: 'Preparing',
    empty: 'Not generated',
    waiting: 'Waiting',
    submitting: 'Submitting',
    generating: 'Generating',
    downloading: 'Downloading',
    ready: 'Ready',
    approved: 'Approved',
    paused: 'Paused',
    failed: 'Failed',
    unknown: 'Unknown',
  };
  // DL-131: only an approved card shows a state badge, under the shot name; the other states show their line or poster text.
  for (const [state, text] of Object.entries(badges)) {
    if (state === 'approved') await expect(card(state).getByTestId('card-badge').locator('.k-badge'), state).toHaveText(text);
    else await expect(card(state).getByTestId('card-badge'), state).toHaveCount(0);
  }

  await expect(card('empty').locator('.k-poster')).toContainText('No video yet');
  await expect(card('waiting').locator('.k-poster')).toContainText('After SH03 is approved');
  await expect(card('submitting').locator('.k-poster')).toContainText('Sending to provider');
  await expect(card('paused').locator('.k-vcard__warn')).toHaveText('Offline. Resumes when you reconnect.');
  await expect(card('failed').locator('.k-vcard__err')).toHaveText('Content filter rejected the prompt.');
  await expect(card('unknown').locator('.k-vcard__warn')).toHaveText('Submit not confirmed. Check status.');
  await expect(card('failed')).toHaveClass(/k-vcard--failed/);

  // DL-131: the refresh glyph appears once in the specimen row, on the unknown card (Retry of a failed card is in the details panel).
  const withGlyph = await page.locator('.k-vcard').evaluateAll((cards, d) => cards.filter((c) => c.querySelector(d) !== null).map((c) => c.className), REFRESH);
  expect(withGlyph).toHaveLength(1);
  expect(withGlyph[0]).toContain('k-vcard--unknown');
});

test('W24 live-seeded: the Shots strips show the seeded cards in the states their rows name', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const strips = page.getByTestId('shots-node');
  await expect(strips).toHaveCount(3);
  const states = (i: number) => strips.nth(i).locator('[data-testid="generation-card"], .k-vcard--preparing').evaluateAll((els) => els.map((e) => e.className.split(' ').find((c: string) => c.startsWith('k-vcard--')) ?? ''));
  await expect(strips.nth(0).locator('.k-vcard')).toHaveCount(5);
  await expect(strips.nth(1).locator('.k-vcard')).toHaveCount(5);
  await expect(strips.nth(2).locator('.k-vcard')).toHaveCount(3);
  expect(await states(2)).toEqual(['k-vcard--preparing', 'k-vcard--preparing', 'k-vcard--preparing']);
  expect(await states(1)).toEqual(['k-vcard--approved', 'k-vcard--ready', 'k-vcard--generating', 'k-vcard--waiting', 'k-vcard--empty']);
  await expect(strips.nth(1).locator('.k-vcard--waiting .k-poster')).toContainText('After SH03 is approved');
  // DL-131: no control on the card; Generate is in the details panel.
  await expect(strips.nth(1).locator('.k-vcard--empty').getByRole('button')).toHaveCount(0);
  await expect(strips.nth(1).locator('.k-vcard--generating [data-testid="card-elapsed"]')).toHaveText(/^\d+:\d{2}$/);
  // The seeded posters are served: an image is drawn in a ready card.
  await expect(strips.nth(1).locator('.k-vcard--ready .k-poster img').first()).toBeVisible();
});
