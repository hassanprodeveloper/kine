// Studio history seed (16 §10, 14 §8): fills a Studio library project.db with N history items, one card + submission +
// take each, deterministic (fixed PRNG, no clock). Pure: takes any better-sqlite3-shaped handle, so the core
// history benchmark can use it (a `generate.ts --studio` option is not built).
interface Stmt {
  run(...a: unknown[]): unknown;
}
export interface StudioSeedDb {
  prepare(sql: string): Stmt;
  transaction<T>(fn: () => T): () => T;
}

export const STUDIO_SEED_BASE_TIME = 1_700_000_000_000;

const pad = (n: number): string => String(n).padStart(8, '0');
export const seedTakeId = (i: number): string => `01STUDIOSEEDTAKE${pad(i)}`;

/** Inserts the library's `studio` node (if absent) and `count` items: 3/4 image, 1/4 video, every 10th a favorite. Newest = highest index. */
export function seedStudioHistory(db: StudioSeedDb, count: number, seed = 1): void {
  let s = seed >>> 0;
  const rnd = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const node = db.prepare("INSERT OR IGNORE INTO node (id,type,canvas,idem_key,state,approval,x,y,created_at,updated_at) VALUES ('studio-node','studio','studio','studio','ready','none',0,0,1,1)");
  const card = db.prepare("INSERT INTO card (id,node_id,kind) VALUES (?,'studio-node','studio')");
  const sub = db.prepare('INSERT INTO studio_submission (id,card_id,modality,model_id,user_prompt,options_json,created_at) VALUES (?,?,?,?,?,?,?)');
  const take = db.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at,favorite) VALUES (?,?,1,0,'standard',?,'byteplus','{}','ready',?,?)");
  db.transaction(() => {
    node.run();
    for (let i = 0; i < count; i++) {
      const video = rnd() < 0.25;
      const model = video ? 'seedance-2.5' : 'seedream-5.0';
      const at = STUDIO_SEED_BASE_TIME + i * 1000;
      card.run(`seedcard${pad(i)}`);
      sub.run(`seedsub${pad(i)}`, `seedcard${pad(i)}`, video ? 'video' : 'image', model, `studio seed prompt ${i}`, '{}', at);
      take.run(seedTakeId(i), `seedcard${pad(i)}`, model, at, i % 10 === 0 ? 1 : 0);
    }
  })();
}
