// V2-T01 (ST-01): every command file declares `meta` (03 §"Operation metadata and readiness").
import { OperationMetaSchema } from '@kine/schema';
import { describe, expect, it } from 'vitest';

type CommandFile = { command?: { type: string }; meta?: unknown };
const files = import.meta.glob<CommandFile>(['./*/*.ts', '!./*/*.test.ts'], { eager: true });
const commandFiles = Object.entries(files).filter(([, m]) => m.command !== undefined);

// V2-T06 quote list (docs/film-workflow/tasks/V2-T06.md Files line).
const QUOTE_LIST = ['card.generate', 'shots.generateDrafts', 'sheet.generate', 'scene.runFixRound']; // V9-T06 adds scene.runFixRound

describe('command meta (ST-01)', () => {
  it('finds the command files', () => {
    expect(commandFiles.length).toBeGreaterThan(70);
  });

  it.each(commandFiles)('%s exports a valid meta', (file, mod) => {
    expect(mod.meta, `${file} lacks \`export const meta\``).toBeDefined();
    expect(OperationMetaSchema.safeParse(mod.meta).success).toBe(true);
  });

  it('destructive and lock commands require approval; spend commands too', () => {
    for (const [file, mod] of commandFiles) {
      const meta = OperationMetaSchema.parse(mod.meta);
      if (meta.riskClass !== 'safe') expect(meta.requiresApproval, file).toBe(true);
    }
  });

  it('spend: quote commands are exactly those in the V2-T06 quote list', () => {
    const quoted = commandFiles
      .filter(([, m]) => OperationMetaSchema.parse(m.meta).spend === 'quote')
      .map(([, m]) => m.command!.type)
      .sort();
    expect(quoted).toEqual([...QUOTE_LIST].sort());
  });

  it('the schema rejects a missing field', () => {
    expect(OperationMetaSchema.safeParse({ riskClass: 'safe', requiresApproval: false, reversible: true }).success).toBe(false);
  });
});
