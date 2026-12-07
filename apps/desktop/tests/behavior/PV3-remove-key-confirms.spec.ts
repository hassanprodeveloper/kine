import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });
type Cmd = { type: string; payload: unknown };
const cmds = (page: Page, type: string) => page.evaluate((t) => ((window as unknown as { __kineFixtureCommands: Cmd[] }).__kineFixtureCommands).filter((c) => c.type === t), type);

// PV3: Remove key asks first; nothing is sent until Remove key is pressed in the dialog.
test('PV3 Remove key opens the dialog and sends nothing before the user confirms', async ({ page }) => {
  await page.goto('/?fixture=providers-list&source=live');
  await page.getByRole('button', { name: 'Remove key' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Remove BytePlus key?');
  await expect(dialog).toContainText('Seedance 2.5 and Seedream 4.0 will disappear from the model menus. History stays. You can add the key again any time.');
  expect(await cmds(page, 'provider.removeKey')).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await cmds(page, 'provider.removeKey')).toHaveLength(0);
  await page.getByRole('button', { name: 'Remove key' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove key' }).click();
  const sent = await cmds(page, 'provider.removeKey');
  expect(sent).toHaveLength(1);
  expect(sent[0]?.payload).toEqual({ provider: 'byteplus', kind: 'api_key' });
});
