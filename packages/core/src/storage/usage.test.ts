// storage.usage logic (10 §11): bytes by category and per scene equal the file sizes on disk.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { measureUsage } from './usage';

let root: string;
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'kine-usage-'))));
afterEach(() => rmSync(root, { recursive: true, force: true }));
const put = (rel: string, n: number): void => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), Buffer.alloc(n));
};

describe('measureUsage', () => {
  it('sums file sizes per category and per scene folder', () => {
    put('scenes/S001_a/SH01/takes/T01.mp4', 1000);
    put('scenes/S001_a/SH01/keyframes/start_v01.png', 200);
    put('scenes/S001_a/SH01/keyframes/frames/f1.jpg', 30);
    put('scenes/S002_b/SH01/takes/T01.mp4', 500);
    put('sheets/characters/ann/look/sheet_v01.png', 70);
    put('audio/voices/ann/a.wav', 5);
    put('imports/x.mp4', 400);
    put('proxies/a1.mp4', 90);
    put('exports/final.mp4', 8000);
    put('tmp/a.part', 11);
    put('project.db.bak-v3', 60);
    put('project.db', 999_999); // the database itself is not a category
    const u = measureUsage(root);
    expect(u.categories).toEqual({ originals: 1000 + 200 + 500 + 70 + 5, imports: 400, proxies: 90, posters: 30, exports: 8000, tmp: 11, backups: 60 });
    expect(u.totalBytes).toBe(1775 + 400 + 90 + 30 + 8000 + 11 + 60);
    expect(u.scenes).toEqual([
      { folderName: 'S001_a', bytes: 1230 },
      { folderName: 'S002_b', bytes: 500 },
    ]);
  });
  it('an empty project is all zeros', () => {
    expect(measureUsage(root).totalBytes).toBe(0);
  });
});
