import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// DL-76 / G8 (headless; no Electron): the app is named Kine and userData stays pinned to the pre-rename folder.
const DESKTOP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('productName is Kine and main pins userData before naming the app', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(DESKTOP, 'package.json'), 'utf8')) as { productName?: string; scripts: Record<string, string> };
  expect(pkg.productName).toBe('Kine');
  expect(pkg.scripts['predev']).toBe('node scripts/dev-app-name.mjs');
  const main = fs.readFileSync(path.join(DESKTOP, 'src/main/index.ts'), 'utf8');
  const pin = main.indexOf("app.setPath('userData'");
  const name = main.indexOf("app.setName('Kine')");
  expect(pin).toBeGreaterThan(-1);
  expect(name).toBeGreaterThan(pin);
});
