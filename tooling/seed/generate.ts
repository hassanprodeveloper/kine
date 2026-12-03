// Seeded perf project (14 §8, Task 1.34): `node tooling/seed/generate.ts <outDir> --seed <n>`.
// Writes `<outDir>/perf-seed/` (a Kine project folder) with a migrated project.db and prints one JSON line:
// { projectId, root, seed, dumpSha256 }. Same seed -> same dumpSha256 (fixed PRNG, fixed clock, no ULID time).
//
// Data goes into the schema the app's own migrations create (`migrations/project`, applied with drizzle's
// migrator like `runMigrations` does); there is no hand-written DDL. ProjectService itself needs Vite
// (`import.meta.glob`), so it cannot run under plain Node: the project row and root nodes are written the
// way its `create` + hooks write them (same columns, `idem_key = 'script'` for the Script node).
//
// Counts (14 §8, slice-1 tables only; subject/look tables arrive in slice 2): 120 scenes, 1,500 shots,
// 4,500 takes, 9,000 attempts, one `take` + one 64 px `poster` asset per take. Perf fixture: the ROOT canvas
// carries exactly 500 nodes (script, scenes, 120 `shots`, 378 `shot`) so the 13 §10 "500 nodes" budget can be
// measured on the canvas that exists in slice 1; the other 1,122 `shot` nodes sit on `scene:<id>` canvases.
import { createHash } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProjectFolders } from '../../packages/core/src/project/folders.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..', '..');
const coreRequire = createRequire(join(repo, 'packages', 'core', 'package.json'));
const Database = coreRequire('better-sqlite3') as new (file: string) => SqliteDb;
const { drizzle } = coreRequire('drizzle-orm/better-sqlite3') as { drizzle: (db: SqliteDb) => unknown };
const { migrate } = coreRequire('drizzle-orm/better-sqlite3/migrator') as {
  migrate: (db: unknown, cfg: { migrationsFolder: string }) => void;
};

interface Stmt {
  run(...a: unknown[]): unknown;
  all(...a: unknown[]): unknown[];
  get(...a: unknown[]): unknown;
}
interface SqliteDb {
  pragma(s: string): unknown;
  prepare(sql: string): Stmt;
  transaction<T>(fn: () => T): () => T;
  close(): void;
}

export const COUNTS = { scenes: 120, shots: 1500, takesPerShot: 3, attemptsPerTake: 2, rootNodes: 500 } as const;
/** Fixed clock: nothing in the seed reads the wall time. */
const NOW = Date.UTC(2026, 0, 1, 12, 0, 0);

/** mulberry32: small, fixed PRNG. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function parseArgs(argv: string[]): { outDir: string; seed: number } {
  const args = argv.slice(2);
  const i = args.indexOf('--seed');
  const seed = i >= 0 ? Number(args[i + 1]) : NaN;
  const outDir = args.find((a, k) => !a.startsWith('--') && k !== i + 1);
  if (outDir === undefined || !Number.isInteger(seed)) {
    console.error('usage: node tooling/seed/generate.ts <outDir> --seed <integer>');
    process.exit(2);
  }
  return { outDir: resolve(outDir), seed };
}

// ---- tiny media ------------------------------------------------------------------------------------------

/** Minimal ISO-BMFF header: a recognisable placeholder, not a playable clip (perf specs never play it). */
export function placeholderMp4(): Buffer {
  const ftyp = Buffer.alloc(24);
  ftyp.writeUInt32BE(24, 0);
  ftyp.write('ftyp', 4, 'ascii');
  ftyp.write('isom', 8, 'ascii');
  ftyp.write('isomiso2', 16, 'ascii');
  return ftyp;
}

// ---- generation ------------------------------------------------------------------------------------------

function generate(outDir: string, seed: number): { projectId: string; root: string; dumpSha256: string } {
  const rand = prng(seed);
  const newId = (): string => {
    let s = '0';
    for (let k = 0; k < 25; k++) s += CROCKFORD[Math.floor(rand() * 32)];
    return s;
  };
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
  const pad = (n: number, w: number): string => String(n).padStart(w, '0');

  const root = join(outDir, 'perf-seed');
  if (existsSync(root)) throw new Error(`${root} already exists`);
  mkdirSync(outDir, { recursive: true });
  createProjectFolders(root);

  const db = new Database(join(root, 'project.db'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  migrate(drizzle(db), { migrationsFolder: join(repo, 'migrations', 'project') });
  const schemaVersion = (db.prepare('SELECT count(*) AS n FROM __drizzle_migrations').get() as { n: number }).n;

  const projectId = newId();
  const slug = 'perf-seed';
  // 64 px poster: a committed fixture (a JPEG encoder is not worth writing); every poster hard-links to one copy.
  const jpeg = readFileSync(join(here, 'fixtures', 'poster-64.jpg'));
  const mp4 = placeholderMp4();
  const sharedDir = join(root, 'imports');
  writeFileSync(join(sharedDir, 'seed-placeholder.mp4'), mp4);
  writeFileSync(join(sharedDir, 'seed-poster.jpg'), jpeg);
  const sharedVideo = join(sharedDir, 'seed-placeholder.mp4');
  const sharedPoster = join(sharedDir, 'seed-poster.jpg');

  // ~2 h script: 120 scenes x one minute each.
  const lines: string[] = [];
  for (let s = 1; s <= COUNTS.scenes; s++) {
    lines.push(`INT. LOCATION ${s} - DAY`, '', `Action line for scene ${s}. ${Math.floor(rand() * 1e6)}`, '', 'ALI', `Dialogue ${s}-${Math.floor(rand() * 1e6)}.`, '');
  }
  const scriptText = lines.join('\n');
  const scriptSha = createHash('sha256').update(scriptText).digest('hex');
  writeFileSync(join(root, 'script', 'v001.md'), scriptText);
  const scriptVersionId = newId();

  const insert = {
    project: db.prepare(
      'INSERT INTO project (id,name,slug,schema_version,settings_json,style_json,script_locked_version_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
    ),
    scriptVersion: db.prepare('INSERT INTO script_version (id,version,source,rel_path,sha256,created_at,approved_at) VALUES (?,?,?,?,?,?,?)'),
    node: db.prepare(
      "INSERT INTO node (id,type,canvas,ref_id,idem_key,state,approval,x,y,created_at,updated_at) VALUES (?,?,?,?,?,'ready',?,?,?,?,?)",
    ),
    scene: db.prepare('INSERT INTO scene (id,order_key,folder_name,slugline,summary,est_duration_sec,approved_at,shots_node_id) VALUES (?,?,?,?,?,?,?,?)'),
    shot: db.prepare(
      "INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,chain_prev,status,approved_at) VALUES (?,?,?,?,?,?,'{}',?,0,?,?)",
    ),
    card: db.prepare("INSERT INTO card (id,node_id,kind,shot_id,selected_take_id,current_take_id,take_count) VALUES (?,?,'shot_video',?,?,?,?)"),
    take: db.prepare(
      "INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,output_asset_id,created_at,finished_at) VALUES (?,?,?,0,'standard','seedance-2.5','byteplus',?,?,?,?,?)",
    ),
    attempt: db.prepare(
      'INSERT INTO attempt (id,take_id,number,trigger,state,auto_retry_count,created_at,submitted_at,finished_at) VALUES (?,?,?,?,?,?,?,?,?)',
    ),
    asset: db.prepare(
      'INSERT INTO asset (id,kind,role,rel_path,state,origin,parent_asset_id,mime,width,height,size_bytes,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    ),
  };

  const grid = (k: number): { x: number; y: number } => ({ x: (k % 25) * 260, y: Math.floor(k / 25) * 160 });
  let rootSlot = 0;

  const write = db.transaction(() => {
    insert.project.run(projectId, 'Perf seed (2 h)', slug, schemaVersion, '{}', '{}', scriptVersionId, NOW, NOW);
    insert.scriptVersion.run(scriptVersionId, 1, 'pasted', 'script/v001.md', scriptSha, NOW, NOW);

    const rootNode = (type: string, refId: string | null, idem: string, approval: string): string => {
      const id = newId();
      const { x, y } = grid(rootSlot++);
      insert.node.run(id, type, 'root', refId, idem, approval, x, y, NOW, NOW);
      return id;
    };
    rootNode('script', null, 'script', 'locked');
    rootNode('scenes', null, 'scenes', 'approved');

    let shotNo = 0;
    let rootShotNodes = COUNTS.rootNodes - 2 - COUNTS.scenes;
    for (let s = 1; s <= COUNTS.scenes; s++) {
      const sceneId = newId();
      const folder = `S${pad(s, 3)}_scene-${pad(s, 3)}`;
      const shotsNode = rootNode('shots', sceneId, `shots:${sceneId}`, 'approved');
      insert.scene.run(sceneId, pad(s, 6), folder, `INT. LOCATION ${s} - DAY`, `Scene ${s} summary`, 60, NOW, shotsNode);
      // 12 or 13 shots per scene: exactly 1,500 in total.
      const inScene = Math.floor((COUNTS.shots * s) / COUNTS.scenes) - Math.floor((COUNTS.shots * (s - 1)) / COUNTS.scenes);
      for (let h = 1; h <= inScene; h++) {
        shotNo++;
        const shotId = newId();
        const shotFolder = `SH${pad(h, 2)}`;
        insert.shot.run(shotId, sceneId, pad(h, 6), shotFolder, 5, 'seedance-2.5', JSON.stringify({ action: `Shot ${shotNo}`, camera: pick(['wide', 'medium', 'close']) }), pick(['in_review', 'approved', 'ready_to_generate']), NOW);
        let nodeId: string;
        if (rootShotNodes > 0) {
          rootShotNodes--;
          nodeId = rootNode('shot', shotId, `shot:${shotId}`, 'none');
        } else {
          nodeId = newId();
          const { x, y } = grid(h - 1);
          insert.node.run(nodeId, 'shot', `scene:${sceneId}`, shotId, `shot:${shotId}`, 'none', x, y, NOW, NOW);
        }
        const cardId = newId();
        const plan = Array.from({ length: COUNTS.takesPerShot }, (_, k) => ({
          n: k + 1,
          takeId: newId(),
          assetId: newId(),
          posterId: newId(),
          status: rand() < 0.1 ? 'failed' : 'ready',
        }));
        const best = plan.filter((r) => r.status === 'ready').at(-1);
        insert.card.run(cardId, nodeId, shotId, best?.takeId ?? null, plan.at(-1)?.takeId ?? null, plan.length);
        for (const p of plan) {
          const rel = `scenes/${folder}/${shotFolder}/takes/T${pad(p.n, 2)}_std_720p_seedance-2-5.mp4`;
          mkdirSync(join(root, dirname(rel)), { recursive: true });
          const t = NOW + shotNo * 1000 + p.n;
          const ready = p.status === 'ready';
          if (ready) {
            linkSync(sharedVideo, join(root, rel));
            linkSync(sharedPoster, join(root, 'proxies', `${p.posterId}.jpg`));
            insert.asset.run(p.assetId, 'video', 'take', rel, 'ready', 'generated', null, 'video/mp4', 1280, 720, mp4.length, t);
            insert.asset.run(p.posterId, 'image', 'poster', `proxies/${p.posterId}.jpg`, 'ready', 'derived', p.assetId, 'image/jpeg', 64, 64, jpeg.length, t);
          }
          insert.take.run(p.takeId, cardId, p.n, JSON.stringify({ relPath: rel }), p.status, ready ? p.assetId : null, t, t + 500);
          // 2 attempts per take: a failed first try, then the real outcome (ready/failed) -> 9,000 attempts.
          for (let a = 1; a <= COUNTS.attemptsPerTake; a++) {
            const state = a < COUNTS.attemptsPerTake ? 'failed' : p.status;
            insert.attempt.run(newId(), p.takeId, a, a === 1 ? 'user' : 'auto_retry', state, a - 1, t + a, t + a, t + a + 100);
          }
        }
      }
    }
  });

  write();

  const dumpSha256 = dumpHash(db);
  db.close();
  return { projectId, root, dumpSha256 };
}

/** Canonical dump: every table's rows in rowid order as JSON lines, tables sorted by name. */
function dumpHash(db: SqliteDb): string {
  const h = createHash('sha256');
  const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((t) => t.name);
  for (const t of tables) {
    h.update(`# ${t}\n`);
    for (const row of db.prepare(`SELECT * FROM "${t}" ORDER BY rowid`).all()) h.update(JSON.stringify(row) + '\n');
  }
  return h.digest('hex');
}

const { outDir, seed } = parseArgs(process.argv);
const res = generate(outDir, seed);
console.log(JSON.stringify({ ...res, seed }));
