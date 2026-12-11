import { expect, test, type Page } from '@playwright/test';

// DL-134 E6-T02: add a text element from the Media panel and style it in Properties; one undo step per change; saved per A-E3-4.
test.use({ viewport: { width: 1440, height: 900 } });

const saves = (page: Page) => page.evaluate(() => (window as unknown as { __kineFixtureCommands: Array<{ type: string }> }).__kineFixtureCommands.filter((c) => c.type === 'editor.save').length);

test('Add text, style it, undo each change, persist across Canvas', async ({ page }) => {
  await page.goto('/?fixture=editor-film&source=live');
  const editor = page.getByRole('region', { name: 'Video editor' });
  const timeline = editor.getByRole('region', { name: 'Timeline' });
  await expect(timeline.getByRole('button', { name: /^S\d{3}_SH\d{2}_T\d{2}/ }).first()).toBeVisible({ timeout: 15_000 });
  const props = editor.getByRole('region', { name: 'Properties' });

  await editor.getByRole('tab', { name: 'Text' }).click();
  await editor.getByRole('button', { name: 'Add text' }).click();
  const clip = timeline.getByRole('button', { name: 'Default text' });
  await expect(clip).toBeVisible();
  await expect(clip).toHaveAttribute('aria-pressed', 'true');
  await expect(timeline.getByRole('button', { name: 'Hide Overlay 1' })).toBeVisible();

  // The preview draws the text: some pixel near the stage centre is not transparent.
  const drawn = () => editor.getByRole('img', { name: 'Preview' }).evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(Math.round(c.width / 2) - 100, Math.round(c.height / 2) - 40, 200, 80).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) return true;
    return false;
  });
  await expect.poll(drawn).toBe(true);

  const text = props.getByRole('textbox', { name: 'Text' });
  await text.fill('Hello');
  await page.keyboard.press('Tab');
  await expect(timeline.getByRole('button', { name: 'Hello' })).toBeVisible();

  await props.getByRole('button', { name: /Font/ }).click();
  await page.getByRole('option', { name: 'Georgia' }).click();
  await props.getByRole('textbox', { name: 'Size' }).fill('48');
  await page.keyboard.press('Enter');
  const color = props.getByRole('textbox', { name: 'Color', exact: true });
  await color.fill('#ffcc00');
  await page.keyboard.press('Enter');
  await props.getByRole('button', { name: 'Bold' }).click();
  await props.getByRole('radio', { name: 'Align left' }).or(props.getByRole('button', { name: 'Align left' })).first().click();
  await props.getByRole('switch', { name: 'Background' }).click({ force: true });

  await expect(props.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true');
  await expect(props.getByRole('textbox', { name: 'Size' })).toHaveValue('48');
  await expect(props.getByRole('textbox', { name: 'Background color' })).toBeVisible();

  // An invalid colour shows the error and saves nothing.
  const before = await saves(page);
  await color.fill('red');
  await page.keyboard.press('Tab');
  await expect(props.getByText('Use a colour as #rrggbb')).toBeVisible();
  expect(await saves(page)).toBe(before);
  await color.fill('#ffcc00');
  await page.keyboard.press('Tab');

  // One undo step per change: Background, Align, Bold, Color, Size, Font, Text, then the insert.
  await timeline.getByRole('button', { name: 'Hello' }).focus();
  for (let i = 0; i < 7; i++) await page.keyboard.press('ControlOrMeta+z');
  await expect(timeline.getByRole('button', { name: 'Default text' })).toBeVisible();
  await expect(props.getByRole('textbox', { name: 'Size' })).toHaveValue('15');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(timeline.getByRole('button', { name: 'Default text' })).toHaveCount(0);
  await expect(timeline.getByRole('button', { name: 'Hide Overlay 1' })).toHaveCount(0);

  for (let i = 0; i < 8; i++) await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(timeline.getByRole('button', { name: 'Hello' })).toBeVisible();

  // Switch to Canvas and back: the text and its style persist.
  await editor.getByRole('radio', { name: 'Canvas' }).click({ force: true });
  await page.getByRole('radio', { name: 'Editor' }).click({ force: true });
  await expect(timeline.getByRole('button', { name: 'Hello' })).toBeVisible({ timeout: 15_000 });
  await timeline.getByRole('button', { name: 'Hello' }).click();
  await expect(props.getByRole('textbox', { name: 'Size' })).toHaveValue('48');
  await expect(props.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
