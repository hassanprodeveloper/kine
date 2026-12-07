import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deliverExport, type DeliverDeps } from './deliver';

let root: string;
let src: string;
let dest: string;
const NOW = Date.UTC(2026, 11, 4, 9, 8, 7);
const base = (over: Partial<Parameters<typeof deliverExport>[0]> = {}) => ({ sourceDir: src, destination: dest, filmSlug: 'my-film', scope: 'project', now: NOW, ...over });
const FINAL = 'my-film_project_20261204-090807';
const rich = { freeBytes: async () => 100 * 1024 ** 3 } satisfies Partial<DeliverDeps>;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'kine-deliver-'));
  src = path.join(root, 'tmp', 'export-1');
  dest = path.join(root, 'out');
  await mkdir(src, { recursive: true });
  await mkdir(dest);
  await writeFile(path.join(src, 'a.mp4'), 'video');
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('deliverExport (DL-101)', () => {
  it('renames the rendered folder into <destination>/<slug>_<scope>_<timestamp> on the same volume', async () => {
    const r = await deliverExport(base(), rich);
    expect(r.path).toBe(path.join(dest, FINAL));
    expect(await readFile(path.join(r.path, 'a.mp4'), 'utf8')).toBe('video');
    expect(await readdir(dest)).toEqual([FINAL]); // no .part left behind
    await expect(stat(src)).rejects.toThrow();
  });
  it('copies then deletes the source on EXDEV', async () => {
    let renames = 0;
    const { rename } = await import('node:fs/promises');
    const r = await deliverExport(
      base(),
      { ...rich, rename: async (a, b) => { if (renames++ === 0) throw Object.assign(new Error('x'), { code: 'EXDEV' }); await rename(a, b); } },
    );
    expect(await readFile(path.join(r.path, 'a.mp4'), 'utf8')).toBe('video');
    await expect(stat(src)).rejects.toThrow();
    expect(await readdir(dest)).toEqual([FINAL]);
  });
  it('keeps the rendered output when the final rename fails (same volume: moved back)', async () => {
    const { rename } = await import('node:fs/promises');
    let n = 0;
    const over = { ...rich, rename: async (a: string, b: string) => { if (n++ === 1) throw Object.assign(new Error('x'), { code: 'EACCES' }); await rename(a, b); } };
    await expect(deliverExport(base(), over)).rejects.toMatchObject({ kine: { code: 'export_destination_unwritable' } });
    expect(await readFile(path.join(src, 'a.mp4'), 'utf8')).toBe('video');
    expect(await readdir(dest)).toEqual([]);
  });
  it('keeps the rendered output when the final rename fails after an EXDEV copy', async () => {
    const { rename } = await import('node:fs/promises');
    let n = 0;
    const over = { ...rich, rename: async (a: string, b: string) => { n++; if (n === 1) throw Object.assign(new Error('x'), { code: 'EXDEV' }); if (n === 2) throw Object.assign(new Error('x'), { code: 'EACCES' }); await rename(a, b); } };
    await expect(deliverExport(base(), over)).rejects.toMatchObject({ kine: { code: 'export_destination_unwritable' } });
    expect(await readFile(path.join(src, 'a.mp4'), 'utf8')).toBe('video');
    expect(await readdir(dest)).toEqual([]);
  });
  it('appends -2, -3 on a name collision', async () => {
    await mkdir(path.join(dest, FINAL));
    const r2 = await deliverExport(base(), rich);
    expect(path.basename(r2.path)).toBe(`${FINAL}-2`);
    await mkdir(src, { recursive: true });
    await writeFile(path.join(src, 'a.mp4'), 'v');
    const r3 = await deliverExport(base(), rich);
    expect(path.basename(r3.path)).toBe(`${FINAL}-3`);
  });
  it('rejects a relative destination', async () => {
    await expect(deliverExport(base({ destination: 'out' }), rich)).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
  });
  it('a missing destination is export_destination_missing', async () => {
    await expect(deliverExport(base({ destination: path.join(root, 'nope') }), rich)).rejects.toMatchObject({ kine: { code: 'export_destination_missing' } });
  });
  it('a file as destination is export_destination_missing', async () => {
    await expect(deliverExport(base({ destination: path.join(src, 'a.mp4') }), rich)).rejects.toMatchObject({ kine: { code: 'export_destination_missing' } });
  });
  it('an unwritable destination is export_destination_unwritable', async () => {
    const access = async () => { throw Object.assign(new Error('no'), { code: 'EACCES' }); };
    await expect(deliverExport(base(), { ...rich, access })).rejects.toMatchObject({ kine: { code: 'export_destination_unwritable' } });
    expect(await readdir(dest)).toEqual([]);
  });
  it('too little free space is disk_full and nothing is written', async () => {
    await expect(deliverExport(base(), { freeBytes: async () => 1024 })).rejects.toMatchObject({ kine: { code: 'disk_full' } });
    expect(await readdir(dest)).toEqual([]);
    expect((await stat(src)).isDirectory()).toBe(true);
  });
});
