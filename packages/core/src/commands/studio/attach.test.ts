import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HandlerCtx } from '../define';
import { command } from './attach';

let root: string;
let src: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kine-attach-'));
  src = mkdtempSync(join(tmpdir(), 'kine-attach-src-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(src, { recursive: true, force: true });
});

function rig(probe?: (f: string) => Promise<Record<string, unknown> | void>, picked: string | null = null) {
  const dialogs: unknown[] = [];
  const runs: unknown[][] = [];
  const events: unknown[] = [];
  const open = {
    root,
    readOnly: false,
    events: { emit: (e: unknown) => void events.push(e) },
    tx: <T>(fn: (tx: unknown) => T): T => fn({ sqlite: { prepare: () => ({ run: (...a: unknown[]) => void runs.push(a) }) } }),
  };
  const hostRpc = {
    call: async (method: string, params: unknown) => {
      dialogs.push([method, params]);
      return { path: picked };
    },
  };
  const engine = { get: (k: string) => (k === 'projects' ? { current: () => open } : k === 'hostRpc' ? hostRpc : { probe: () => probe }) };
  const ctx = { client: { id: 'c', permissions: [] }, now: 1_700_000_000_000, engine, projectId: 'p' } as unknown as HandlerCtx;
  return { ctx, runs, events, dialogs };
}

describe('studio.attach', () => {
  it('without a path opens the host file dialog with the reference file types and attaches the pick (A-56)', async () => {
    const f = join(src, 'p.png');
    writeFileSync(f, Buffer.from('png-bytes'));
    const { ctx, runs, dialogs } = rig(async () => ({ width: 8, height: 8 }), f);
    const out = await command.handle(ctx, { source: 'file' });
    expect(out).toMatchObject({ kind: 'image' });
    expect(runs).toHaveLength(1);
    const [method, params] = dialogs[0] as [string, { filters: { extensions: string[] }[] }];
    expect(method).toBe('dialog.openFile');
    expect(params.filters.flatMap((x) => x.extensions).sort()).toEqual(['aac', 'jpeg', 'jpg', 'm4a', 'mov', 'mp3', 'mp4', 'png', 'wav', 'webm', 'webp']);
  });
  it('a cancelled dialog returns null and records nothing', async () => {
    const { ctx, runs, events } = rig(async () => ({}), null);
    expect(await command.handle(ctx, { source: 'file' })).toBeNull();
    expect(runs).toHaveLength(0);
    expect(events).toHaveLength(0);
  });
  it('a given path never opens the dialog', async () => {
    const f = join(src, 'g.png');
    writeFileSync(f, Buffer.from('png-bytes'));
    const { ctx, dialogs } = rig(async () => ({}));
    await command.handle(ctx, { source: 'file', path: f });
    expect(dialogs).toHaveLength(0);
  });
  it('copies an image into inputs/ and records an imported asset', async () => {
    const f = join(src, 'a.PNG');
    writeFileSync(f, Buffer.from('png-bytes'));
    const { ctx, runs, events } = rig(async () => ({ width: 640, height: 360 }));
    const out = await command.handle(ctx, { source: 'file', path: f });
    expect(out).toMatchObject({ kind: 'image', width: 640, height: 360 });
    expect(existsSync(join(root, 'inputs', `${out!.assetId}.png`))).toBe(true);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toContain(`inputs/${out!.assetId}.png`);
    expect(events).toHaveLength(1);
  });
  it('classifies video and audio and returns the probed duration', async () => {
    const v = join(src, 'v.mp4');
    const a = join(src, 'a.wav');
    writeFileSync(v, 'v');
    writeFileSync(a, 'a');
    const { ctx } = rig(async () => ({ durationMs: 4000.4 }));
    expect(await command.handle(ctx, { source: 'file', path: v })).toMatchObject({ kind: 'video', durationMs: 4000 });
    expect(await command.handle(ctx, { source: 'file', path: a })).toMatchObject({ kind: 'audio' });
  });
  it('refuses unknown types, relative paths, empty files and failed decodes; leaves nothing behind', async () => {
    const txt = join(src, 'n.txt');
    const empty = join(src, 'e.png');
    const bad = join(src, 'b.png');
    writeFileSync(txt, 'x');
    writeFileSync(empty, '');
    writeFileSync(bad, 'zz');
    const { ctx, runs } = rig();
    await expect(command.handle(ctx, { source: 'file', path: txt })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    await expect(command.handle(ctx, { source: 'file', path: 'rel.png' })).rejects.toBeDefined();
    await expect(command.handle(ctx, { source: 'file', path: empty })).rejects.toBeDefined();
    const failing = rig(async () => Promise.reject(new Error('x')));
    await expect(command.handle(failing.ctx, { source: 'file', path: bad })).rejects.toBeDefined();
    expect(runs).toHaveLength(0);
    expect(failing.runs).toHaveLength(0);
  });
});
