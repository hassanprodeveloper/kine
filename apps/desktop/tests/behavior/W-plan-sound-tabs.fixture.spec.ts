import { expect, test } from '@playwright/test';
import { fillField, openSelect, pickOption } from './helpers/kit';

// W-plan-sound-tabs (U7-T02): the Plan and Sound tabs use kit fields, selects, radios and a checkbox; nothing is sent until Save.
test.use({ viewport: { width: 1440, height: 1640 } });

const sent = (page: import('@playwright/test').Page) => page.evaluate(() => ((window as unknown as { __kineFixtureCommands?: unknown[] }).__kineFixtureCommands ?? []).length);

test('Plan tab: Write by hand, Intent, Camera select, Signature radio by arrows, Cancel; no command sent', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  const before = await sent(page);
  await panel.getByRole('tab', { name: 'Plan' }).focus();
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');
  await panel.getByRole('button', { name: 'Write by hand' }).click();
  await fillField(page, 'Intent', 'Show the fear closing in.');
  await expect(panel.getByRole('textbox', { name: 'Intent' })).toHaveValue('Show the fear closing in.');
  const list = await openSelect(page, 'Camera 1');
  await pickOption(list, 'Dolly in');
  await expect(panel.getByRole('button', { name: /Camera 1/ })).toContainText('Dolly in');
  const first = panel.getByRole('radio', { name: 'Signature 1' });
  await first.focus();
  await page.keyboard.press('Space');
  await expect(first).toBeChecked();
  await panel.getByRole('button', { name: 'Add' }).first().click();
  await panel.getByRole('radio', { name: 'Signature 1' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(panel.getByRole('radio', { name: 'Signature 2' })).toBeChecked();
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel.getByRole('button', { name: 'Write by hand' })).toBeVisible();
  expect(await sent(page)).toBe(before);
});

test('Sound tab: Write by hand, the turn checkbox toggles with Space, Cancel; no command sent', async ({ page }) => {
  await page.goto('/?fixture=scene-review&source=live');
  const panel = page.getByRole('complementary', { name: 'Scene details' });
  const before = await sent(page);
  await panel.getByRole('tab', { name: 'Sound' }).focus();
  await page.keyboard.press('Enter');
  await panel.getByRole('button', { name: 'Write by hand' }).click();
  const turn = panel.getByRole('checkbox', { name: 'This scene is the turn' });
  await turn.focus();
  await page.keyboard.press('Space');
  await expect(turn).toBeChecked();
  await page.keyboard.press('Space');
  await expect(turn).not.toBeChecked();
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel.getByRole('button', { name: 'Write by hand' })).toBeVisible();
  expect(await sent(page)).toBe(before);
});
