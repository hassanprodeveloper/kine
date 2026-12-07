// Claude Code skill source: the only place that knows the `~/.claude` skills layout (CONVENTIONS "Architecture rules").
import { createHash } from 'node:crypto';
import fsp from 'node:fs/promises';
import { join } from 'node:path';
import { CLAUDE_MODELS } from '../../../llm/backends/claude-cli/models.js';
import type { FoundSkill, SkillSource, SkippedEntry, SourceScan } from '../types.js';
import { findSkillDirs, readSkill, relTo } from '../walk.js';
import { readEnabledPlugins, readInstallPaths } from './plugins.js';

export { resolveConfigDir } from './config-dir.js';

const HAIKU = CLAUDE_MODELS.find((m) => m.id === 'haiku')!.id;

export function createClaudeSkillSource(opts: { configDir: () => string }): SkillSource {
  return {
    id: 'claude-code',
    owner: 'claude-cli',
    triageModel: HAIKU,
    displayName: 'Claude Code',
    async scan(): Promise<SourceScan> {
      let root: string;
      try {
        root = await fsp.realpath(opts.configDir());
      } catch {
        return { status: 'not_available', reason: 'missing' };
      }
      const home = await findSkillDirs(join(root, 'skills'), 5);
      if (home.rootError !== null) return { status: 'not_available', reason: home.rootError };

      const skipped: SkippedEntry[] = home.skipped.map((s) => ({ relPath: relTo(root, s.path), why: s.why }));
      const found = new Map<string, FoundSkill>();
      const take = async (dirs: string[], plugin: string | null): Promise<void> => {
        for (const dir of dirs) {
          if (found.has(dir)) continue;
          const r = await readSkill(dir);
          if (!r.ok) {
            skipped.push({ relPath: relTo(root, dir), why: r.why });
            continue;
          }
          found.set(dir, {
            id: createHash('sha256').update(dir).digest('hex'),
            realPath: dir,
            plugin,
            ...r.skill,
          });
        }
      };
      await take(home.dirs, null);

      const installs = await readInstallPaths(root);
      for (const id of await readEnabledPlugins(root)) {
        const plugin = id.split('@')[0] ?? id;
        for (const p of installs.get(id) ?? []) {
          const w = await findSkillDirs(join(p, 'skills'), 10);
          for (const s of w.skipped) skipped.push({ relPath: relTo(root, s.path), why: s.why });
          await take(w.dirs, plugin);
        }
      }
      const skills = [...found.values()].sort((a, b) => (a.realPath < b.realPath ? -1 : 1));
      skipped.sort((a, b) => (a.relPath < b.relPath ? -1 : 1));
      return { status: 'ok', skills, skipped };
    },
  };
}
