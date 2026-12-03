// Query discovery (DL-22, Q-1-21): every `core/queries/<name>.ts` exports `query = defineQuery({...})`.
import type { QueryDef } from './define';

type QueryFile = { query?: QueryDef };

export function buildQueryRegistry(files: Record<string, QueryFile>): Map<string, QueryDef> {
  const out = new Map<string, QueryDef>();
  for (const [file, mod] of Object.entries(files)) {
    const def = mod.query;
    if (def === undefined) continue;
    if (out.has(def.type)) throw new Error(`duplicate query type "${def.type}" (${file})`);
    out.set(def.type, def);
  }
  return out;
}

export function discoverQueries(): Map<string, QueryDef> {
  return buildQueryRegistry(
    import.meta.glob<QueryFile>(['./*.ts', '!./*.test.ts', '!./define.ts', '!./registry.ts'], {
      eager: true,
    }),
  );
}
