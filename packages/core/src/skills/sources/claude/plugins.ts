// Claude Code plugin skills (the only place that knows the plugin layout). Reads exactly one key of settings.json
// (`enabledPlugins`) and the install records; everything else is dropped at once.
import fsp from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export async function readEnabledPlugins(configDir: string): Promise<string[]> {
  const data = await readJson(join(configDir, 'settings.json'));
  if (!isObj(data)) return [];
  const enabled = data.enabledPlugins;
  if (!isObj(enabled)) return [];
  return Object.entries(enabled)
    .filter(([, v]) => v === true)
    .map(([k]) => k);
}

/** Install paths per plugin id (user scope only, A-FB4-T01-4). Shape is UNVERIFIED (A-FB0-T03-1): read defensively. */
export async function readInstallPaths(configDir: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const data = await readJson(join(configDir, 'plugins', 'installed_plugins.json'));
  const add = (id: unknown, rec: unknown): void => {
    if (typeof id !== 'string' || !isObj(rec)) return;
    const scope = rec.scope;
    if (scope !== undefined && scope !== 'user') return;
    if (typeof rec.installPath !== 'string' || rec.installPath === '') return;
    const p = isAbsolute(rec.installPath) ? rec.installPath : resolve(configDir, rec.installPath);
    out.set(id, [...(out.get(id) ?? []), p]);
  };
  const fromList = (list: unknown[]): void => {
    for (const r of list) if (isObj(r)) add(r.id ?? r.name ?? r.plugin, r);
  };
  if (Array.isArray(data)) fromList(data);
  else if (isObj(data)) {
    const box = data.plugins ?? data;
    if (Array.isArray(box)) fromList(box);
    else if (isObj(box)) {
      for (const [id, v] of Object.entries(box)) {
        if (Array.isArray(v)) for (const r of v) add(id, r);
        else add(id, v);
      }
    }
  }
  return out;
}
