import { expect, test } from '@playwright/test';

// C11 (W23): a card chained to the previous shot waits ("After SHnn is approved") with Generate disabled; after the previous
// shot is approved the card is Not generated with Generate pressable, and nothing was submitted until the user presses it.
type Win = {
  __kineFixtureCommands: unknown[];
  __kineStore: { setState(f: (s: { entities: Record<string, Record<string, Record<string, unknown>>> }) => unknown): void };
};

test.use({ viewport: { width: 3528, height: 1560 } }); // the canvas-full-pipeline artboard (SCREEN-MAP)

test('C11 live-seeded: the waiting card has Generate disabled, approval enables it and submits nothing', async ({ page }) => {
  await page.goto('/?fixture=canvas-full-pipeline&source=live');
  const waiting = page.locator('[data-card-state="waiting"]', { hasText: 'SH04' });
  await expect(waiting).toHaveCount(1);
  await expect(waiting.getByTestId('card-note')).toHaveText('After SH03 is approved');
  // DL-131: Generate is in the details panel; the card has none.
  await expect(waiting.getByRole('button', { name: 'Generate', exact: true })).toHaveCount(0);
  await waiting.click({ position: { x: 20, y: 10 } });
  const panel = page.getByRole('complementary', { name: 'Inspector' });
  const generate = panel.getByRole('button', { name: 'Generate', exact: true });
  await expect(generate).toBeDisabled();
  await generate.dispatchEvent('click');
  expect(await page.evaluate(() => ((window as unknown as Win).__kineFixtureCommands as { type: string }[]).filter((c) => !['shot.preflight', 'node.place'].includes(c.type)))).toEqual([]);

  // The previous shot (SH03) is approved: the card is Not generated and Generate is pressable.
  await page.evaluate(() => {
    (window as unknown as Win).__kineStore.setState((s) => {
      const shots = s.entities['shots']!;
      const scene = Object.values(shots).find((x) => x['folder_name'] === 'SH04' && x['chain_prev'] === true)!['scene_id'];
      const id = Object.keys(shots).find((k) => shots[k]!['folder_name'] === 'SH03' && shots[k]!['scene_id'] === scene)!;
      return { entities: { ...s.entities, shots: { ...shots, [id]: { ...shots[id]!, status: 'approved' } } } };
    });
  });
  const empty = page.locator('[data-card-state="empty"]', { hasText: 'SH04' });
  await expect(empty).toHaveCount(1);
  expect(await page.evaluate(() => ((window as unknown as Win).__kineFixtureCommands as { type: string }[]).filter((c) => !['shot.preflight', 'node.place'].includes(c.type)))).toEqual([]); // approving submits nothing
  await expect(generate).toBeEnabled();
  await generate.click();
  await expect.poll(() => page.evaluate(() => ((window as unknown as Win).__kineFixtureCommands as { type: string }[]).filter((c) => !['shot.preflight', 'node.place'].includes(c.type)).length)).toBe(1);
});
