// V2-T01 (ST-01): every command file declares `meta` (03 §"Operation metadata and readiness").
import { OperationMetaSchema } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { discoverQueries } from '../queries/registry';

type CommandFile = { command?: { type: string }; meta?: unknown };
const files = import.meta.glob<CommandFile>(['./*/*.ts', '!./*/*.test.ts'], { eager: true });
const commandFiles = Object.entries(files).filter(([, m]) => m.command !== undefined);

// V17-T02 (A-O29): each quoted spend command and the query that quotes it.
const QUOTE_MAP: Record<string, string> = {
  'card.generate': 'card.quote',
  'shots.generateDrafts': 'shots.quote',
  'sheet.generate': 'sheet.quote',
  'sheet.revise': 'sheet.quote',
  'scene.runFixRound': 'scene.fixRoundQuote',
};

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

  it('every spend: quote command is in the quote map and its query is registered', () => {
    const queries = discoverQueries();
    for (const [file, m] of commandFiles) {
      if (OperationMetaSchema.parse(m.meta).spend !== 'quote') continue;
      const type = m.command!.type;
      expect(QUOTE_MAP[type], `${file} (${type}) is quoted but not in the quote map`).toBeDefined();
      expect(queries.has(QUOTE_MAP[type]!), `${QUOTE_MAP[type]} is not a registered query`).toBe(true);
    }
  });

  it('every quote-map entry is a command with riskClass spend', () => {
    const byType = new Map(commandFiles.map(([, m]) => [m.command!.type, OperationMetaSchema.parse(m.meta)]));
    for (const type of Object.keys(QUOTE_MAP)) {
      expect(byType.has(type), `${type} is no command`).toBe(true);
      expect(byType.get(type)!.riskClass, type).toBe('spend');
      expect(byType.get(type)!.spend, type).toBe('quote');
    }
  });

  it('the schema rejects a missing field', () => {
    expect(OperationMetaSchema.safeParse({ riskClass: 'safe', requiresApproval: false, reversible: true }).success).toBe(false);
  });
});
