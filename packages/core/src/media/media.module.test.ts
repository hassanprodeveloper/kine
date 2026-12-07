// media.enqueueProbe (Task 2.07): fills dims of an imported image with ffprobe only (no poster, no proxy).
// The ffmpeg binaries are empty marker files and the process runner is a fake, so this runs on every OS.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import appDbModule from '../app/app-db.module';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, ProcessRunner, SpawnResult, Transport } from '../host/ports';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { OpenProject, ProjectService } from '../project/service';
import downloaderModule from '../storage/downloader.module';
import { ffmpegBinaries } from './ffmpeg';
import mediaModule, { type MediaService } from './media.module';

const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-media-unit-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

const PNG_PROBE = JSON.stringify({ streams: [{ codec_type: 'video', codec_name: 'png', width: 640, height: 360, avg_frame_rate: '0/0' }], format: { format_name: 'png_pipe', size: '99' } });

async function boot(withBinaries: boolean) {
  const resources = join(dir, 'res');
  if (withBinaries) {
    const bins = ffmpegBinaries(resources, process.platform, process.arch);
    mkdirSync(dirname(bins.ffmpeg), { recursive: true });
    writeFileSync(bins.ffmpeg, '');
    writeFileSync(bins.ffprobe, '');
  }
  const spawned: { file: string; args: string[] }[] = [];
  const process_: ProcessRunner = {
    spawn: async (file, args) => {
      spawned.push({ file, args });
      if (args.includes('-sseof')) writeFileSync(args[args.length - 1]!, 'png'); // fake the extracted frame
      return { code: 0, signal: null, stdout: PNG_PROBE, stderr: '' } satisfies SpawnResult;
    },
  };
  const transport: Transport = { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined };
  const host = { process: process_, clock: { now: () => 1000 }, timers: { setTimeout: () => ({}), clearTimeout: () => undefined }, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  let media!: MediaService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project', 'media'], init: (c) => {
      projects = c.get('projects');
      media = c.get('media');
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, projectModule, downloaderModule, mediaModule, probe],
  });
  engines.push(engine);
  const created = projects.create({ name: 'M', root: join(dir, 'projects') });
  const project: OpenProject = projects.open(created.id);
  await media.idle();
  spawned.length = 0;
  return { project, media, spawned };
}

const addSheet = (p: OpenProject, id: string): void =>
  void p.tx((tx) =>
    tx.sqlite
      .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, created_at) VALUES (?, 'image', 'sheet', ?, 'ready', 'imported', 'image/png', 1)")
      .run(id, `sheets/props/lamp/default/${id}.png`),
  );

describe('media.enqueueProbe', () => {
  it('runs ffprobe on the asset and fills width/height, and emits asset.updated; no poster, no proxy', async () => {
    const { project, media, spawned } = await boot(true);
    addSheet(project, 'A1');
    const events: { id: string; w?: number | null; h?: number | null }[] = [];
    project.events.on('asset.updated', (e) => events.push({ id: e.entityId, w: e.data.width, h: e.data.height }));
    media.enqueueProbe(project.id, 'A1');
    await media.idle();
    expect(spawned).toHaveLength(1);
    expect(spawned[0]!.file).toBe(ffmpegBinaries(join(dir, 'res'), process.platform, process.arch).ffprobe);
    expect(project.tx((tx) => tx.sqlite.prepare('SELECT width, height, mime FROM asset WHERE id = ?').get('A1'))).toEqual({ width: 640, height: 360, mime: 'image/png' });
    expect(events).toEqual([{ id: 'A1', w: 640, h: 360 }]);
    expect(project.tx((tx) => tx.sqlite.prepare("SELECT COUNT(*) AS c FROM asset WHERE role IN ('poster','proxy')").get())).toEqual({ c: 0 });
  });

  it('does nothing for a project that is not open', async () => {
    const { media, spawned } = await boot(true);
    media.enqueueProbe('nope', 'A1');
    await media.idle();
    expect(spawned).toEqual([]);
  });

  it('does nothing when ffmpeg is missing', async () => {
    const { project, media, spawned } = await boot(false);
    addSheet(project, 'A1');
    media.enqueueProbe(project.id, 'A1');
    await media.idle();
    expect(spawned).toEqual([]);
    expect(media.status().available).toBe(false);
  });
});

describe('last-frame capture on take ready (V14-T02)', () => {
  const addTake = (p: OpenProject, id: string): void =>
    void p.tx((tx) =>
      tx.sqlite
        .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, created_at) VALUES (?, 'video', 'take', ?, 'pending', 'generated', 'video/mp4', 1)")
        .run(id, `scenes/S001_a/SH01/takes/T02_std_480p_m.mp4`),
    );
  const ready = (p: OpenProject, id: string): void =>
    void p.tx((tx) => {
      tx.sqlite.prepare("UPDATE asset SET state = 'ready' WHERE id = ?").run(id);
      p.events.emit([{ type: 'asset.updated', entityId: id, data: { state: 'ready' } }]);
    });

  it('writes keyframes/last_T02.png once, as a keyframe asset child; a second ready event adds nothing', async () => {
    const { project, media } = await boot(true);
    addTake(project, 'V1');
    ready(project, 'V1');
    await media.idle();
    const q = () => project.tx((tx) => tx.sqlite.prepare("SELECT rel_path, state, parent_asset_id, origin FROM asset WHERE role = 'keyframe'").all());
    expect(q()).toEqual([{ rel_path: 'scenes/S001_a/SH01/keyframes/last_T02.png', state: 'ready', parent_asset_id: 'V1', origin: 'derived' }]);
    expect(existsSync(join(project.root, 'scenes/S001_a/SH01/keyframes/last_T02.png'))).toBe(true);
    expect(existsSync(join(project.root, 'scenes/S001_a/SH01/keyframes/last_T02.tmp.png'))).toBe(false);
    ready(project, 'V1');
    await media.idle();
    expect(q()).toHaveLength(1);
  });
});
