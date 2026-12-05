import { expect, test, type Page } from '@playwright/test';
import { openHomeLive, sentCommands } from './home-a-live';

// H4 on the live Home (stub engine): Add opens the host picker through `studio.attach` with no path, drag-drop sends each
// dropped file's path, and the manifest limit blocks a further add with the counter in warning-text (A-56).
const tiles = (page: Page) => page.getByRole('grid', { name: 'References' }).getByRole('row');
const add = (page: Page) => page.getByRole('button', { name: 'Add', exact: true });
const counter = (page: Page) => page.getByTestId('refs-counter');

async function drop(page: Page, names: string[], paths: Record<string, string>): Promise<void> {
  await page.evaluate(
    ([n, p]) => {
      (window as unknown as { kine: { getPathForFile?: (f: File) => string } }).kine.getPathForFile = (f) => (p as Record<string, string>)[f.name] ?? '';
      const dt = new DataTransfer();
      for (const name of n as string[]) dt.items.add(new File(['x'], name));
      const zone = document.querySelector('[data-testid="refs"] .k-refs')!;
      for (const type of ['dragenter', 'dragover', 'drop']) zone.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
    },
    [names, paths] as const,
  );
}

test('H4 live: Add sends studio.attach without a path and the tile and counter appear', async ({ page }) => {
  await openHomeLive(page);
  await expect(tiles(page)).toHaveCount(0);
  await add(page).click();
  await expect(tiles(page)).toHaveCount(1);
  await expect(counter(page)).toHaveText(/^1 of \d+ images/);
  const attach = (await sentCommands(page)).filter((c) => c.type === 'studio.attach');
  expect(attach.map((c) => c.payload)).toEqual([{ source: 'file' }]);
});

test('H4 live: dropping files attaches each by its path and skips a file with no path', async ({ page }) => {
  await openHomeLive(page);
  await drop(page, ['a.png', 'b.mp4', 'gone.png'], { 'a.png': '/disk/a.png', 'b.mp4': '/disk/b.mp4' });
  await expect(tiles(page)).toHaveCount(2);
  const attach = (await sentCommands(page)).filter((c) => c.type === 'studio.attach');
  expect(attach.map((c) => c.payload)).toEqual([
    { source: 'file', path: '/disk/a.png' },
    { source: 'file', path: '/disk/b.mp4' },
  ]);
});

test('H4 live: past the model limit the add is blocked and the counter turns to warning-text', async ({ page }) => {
  await openHomeLive(page);
  await page.getByTestId('model-chip').click();
  await page.getByRole('menuitemradio', { name: /Hailuo 02/ }).click(); // one image
  await expect(counter(page)).toHaveText('0 of 1 images');
  await add(page).click();
  await expect(tiles(page)).toHaveCount(1);
  await expect(counter(page)).toHaveText('1 of 1 images');
  await add(page).click();
  await expect.poll(async () => (await sentCommands(page)).filter((c) => c.type === 'studio.attach').length).toBe(2);
  await expect(tiles(page)).toHaveCount(1);
  const warn = await page.evaluate(() => {
    const el = document.createElement('div');
    el.style.color = 'var(--warning-text)';
    document.body.appendChild(el);
    return getComputedStyle(el).color;
  });
  await expect(counter(page)).toHaveCSS('color', warn);
  await tiles(page).first().getByRole('button', { name: 'Remove' }).click();
  await expect(counter(page)).not.toHaveCSS('color', warn);
});
