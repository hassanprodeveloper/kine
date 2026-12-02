import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

type Mod = { applyAppName: (plist: string, name: string, platform?: string) => string[] };
const scriptPath = path.resolve(__dirname, '../../scripts/dev-app-name.mjs');
const load = async (): Promise<Mod> => (await import(/* @vite-ignore */ scriptPath)) as Mod;

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Electron</string>
<key>CFBundleDisplayName</key><string>Electron</string>
<key>CFBundleIdentifier</key><string>com.github.Electron</string>
</dict></plist>
`;
const dirs: string[] = [];
function tmpPlist(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-plist-'));
  dirs.push(d);
  const p = path.join(d, 'Info.plist');
  fs.writeFileSync(p, SAMPLE);
  return p;
}
const get = (p: string, k: string): string =>
  spawnSync('plutil', ['-extract', k, 'raw', '-o', '-', p], { encoding: 'utf8' }).stdout.trim();
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('dev-app-name (DL-76)', () => {
  it('exits without writing on a non-darwin platform', async () => {
    const { applyAppName } = await load();
    const p = tmpPlist();
    expect(applyAppName(p, 'Kine', 'linux')).toEqual([]);
    expect(fs.readFileSync(p, 'utf8')).toBe(SAMPLE);
  });
  it.skipIf(process.platform !== 'darwin')('sets both keys, is idempotent, reverts, keeps the bundle id', async () => {
    const { applyAppName } = await load();
    const p = tmpPlist();
    expect(applyAppName(p, 'Kine')).toEqual(['CFBundleName', 'CFBundleDisplayName']);
    expect(get(p, 'CFBundleName')).toBe('Kine');
    expect(get(p, 'CFBundleDisplayName')).toBe('Kine');
    expect(applyAppName(p, 'Kine')).toEqual([]);
    expect(applyAppName(p, 'Electron')).toHaveLength(2);
    expect(get(p, 'CFBundleName')).toBe('Electron');
    expect(get(p, 'CFBundleDisplayName')).toBe('Electron');
    expect(get(p, 'CFBundleIdentifier')).toBe('com.github.Electron');
  });
});
