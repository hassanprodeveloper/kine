// Test rig for the export runner/scope tests: a real project (migrated project.db) with scenes, shots, selected takes and files.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { openAppDb, type AppDb } from '../app/db';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { hook as interruptStale } from '../project/hooks/interrupt-stale-nodes';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';

const migrations = resolve(__dirname, '../../../../migrations');
const timers: Timers = { setTimeout: () => 0, clearTimeout: () => undefined };

export interface Rig {
  dir: string;
  open: OpenProject;
  /** Adds a shot (and a scene when `scene` is new) with a card; `take` = selected ready take with a file, `null` = none. */
  addShot(o: { scene: string; sceneKey: string; shot: string; shotKey: string; take: number | null; durationSec?: number; ms?: number }): void;
  dispose(): void;
}

export function makeRig(): Rig {
  const dir = mkdtempSync(join(tmpdir(), 'kine-export-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  const appDb: AppDb = openAppDb(paths);
  const svc: ProjectService = createProjectService({
    appDb, clock: { now: () => 1 }, timers, hub: new StreamHub({ timers }), migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: process.pid, appVersion: 't' }, hooks: [interruptStale],
  });
  const open = svc.open(svc.create({ name: 'Film', root: join(dir, 'projects') }).id);
  mkdirSync(join(open.root, 'assets'), { recursive: true });
  open.tx((tx) => void tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES ('n1','shots','main','k','ready',1,1)").run());
  return {
    dir,
    open,
    addShot(o) {
      open.tx((tx) => {
        const q = tx.sqlite;
        if (!q.prepare('SELECT 1 FROM scene WHERE id = ?').get(o.scene)) q.prepare('INSERT INTO scene (id,order_key,folder_name) VALUES (?,?,?)').run(o.scene, o.sceneKey, `S_${o.scene}`);
        q.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,?,'{}')").run(o.shot, o.scene, o.shotKey, `SH_${o.shot}`, o.durationSec ?? 4);
        let takeId: string | null = null;
        if (o.take !== null) {
          takeId = `t-${o.shot}`;
          const rel = `assets/${o.shot}.mp4`;
          writeFileSync(join(open.root, rel), 'x');
          q.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at,duration_ms) VALUES (?,'video','take',?,'ready','generated',1,?)").run(`a-${o.shot}`, rel, o.ms ?? null);
          q.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,?,'shot_video',?)").run(`c-${o.shot}`, 'n1', o.shot);
          q.prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,created_at) VALUES (?,?,?,'final','{}','ready',?,1)").run(takeId, `c-${o.shot}`, o.take, `a-${o.shot}`);
        } else q.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,?,'shot_video',?)").run(`c-${o.shot}`, 'n1', o.shot);
        q.prepare('UPDATE card SET selected_take_id = ? WHERE shot_id = ?').run(takeId, o.shot);
      });
    },
    dispose() {
      open.db.close?.();
      appDb.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
