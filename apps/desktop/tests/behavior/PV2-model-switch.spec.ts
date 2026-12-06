import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });
type Cmd = { type: string; payload: unknown };
const cmds = (page: Page, type: string) => page.evaluate((t) => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === t), type);

// PV2 on the live-seeded Providers page (S6-T14): one model row and one switch per model; a switch writes `models.disabled` through settings.update.
test('PV2 the detail lists the provider models, a switch each, and turning one off patches models.disabled', async ({ page }) => {
  await page.goto('/?fixture=providers-list&source=live');
  const rows = page.getByTestId('model-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Seedance 2.5');
  await expect(rows.nth(1)).toContainText('Seedream 4.0');
  await expect(page.getByText('Turned-off models are hidden from the model menus.')).toBeVisible();
  const sw = page.getByRole('switch', { name: 'Use Seedream 4.0' });
  await expect(sw).toBeChecked();
  await sw.click({ force: true }); // the kit's visual track covers the hidden input; the click lands on the track
  await expect(sw).not.toBeChecked();
  const sent = await cmds(page, 'settings.update');
  expect(sent).toHaveLength(1);
  expect(sent[0]?.payload).toEqual({ patch: { 'models.disabled': ['seedream-4.0'] } });
  await sw.click({ force: true }); // the kit's visual track covers the hidden input; the click lands on the track
  await expect(sw).toBeChecked();
  expect((await cmds(page, 'settings.update')).at(-1)?.payload).toEqual({ patch: { 'models.disabled': [] } });
});
