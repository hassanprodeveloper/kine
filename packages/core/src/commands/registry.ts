// Command discovery (DL-22, Q-1-21): every `core/commands/<namespace>/<verb>.ts` exports
// `command = defineCommand({...})`; nothing lists them by hand.
import { OperationMetaSchema } from '@kine/schema';
import type { CommandDef } from './define';

type CommandFile = { command?: CommandDef; meta?: unknown };

export function buildCommandRegistry(files: Record<string, CommandFile>): Map<string, CommandDef> {
  const out = new Map<string, CommandDef>();
  for (const [file, mod] of Object.entries(files)) {
    const def = mod.command;
    if (def === undefined) continue;
    if (mod.meta === undefined) throw new Error(`command file ${file} lacks \`export const meta\``);
    const parsed = OperationMetaSchema.safeParse(mod.meta);
    if (!parsed.success) throw new Error(`command file ${file} has an invalid meta: ${parsed.error.message}`);
    if (out.has(def.type)) throw new Error(`duplicate command type "${def.type}" (${file})`);
    out.set(def.type, def);
  }
  return out;
}

export function discoverCommands(): Map<string, CommandDef> {
  return buildCommandRegistry(
    import.meta.glob<CommandFile>(['./*/*.ts', '!./*/*.test.ts'], { eager: true }),
  );
}
