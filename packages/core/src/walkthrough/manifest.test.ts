// V11-T02 (DM-12): the walkthrough list is complete. Every stage and every discovered command is walked or excluded with a reason.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { OperationMetaSchema } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { discoverCommands } from '../commands/registry';
import { STAGE_ORDER } from '../queries/projectStages';
import { ALLOWED_REASONS, EXCLUDED, SPEND, WALKTHROUGH, walkedQueries, walkedTypes } from './manifest';

const commands = [...discoverCommands().keys()];
type CommandFile = { command?: { type: string }; meta?: unknown };
const files = import.meta.glob<CommandFile>(['../commands/*/*.ts', '!../commands/*/*.test.ts'], { eager: true });
const riskOf = new Map(Object.values(files).filter((m) => m.command !== undefined).map((m) => [m.command!.type, OperationMetaSchema.parse(m.meta).riskClass]));
const doc = readFileSync(resolve(__dirname, '../../../../docs/film-workflow/WALKTHROUGH.md'), 'utf8');

describe('walkthrough manifest (DM-12)', () => {
  it('has an entry for every project stage', () => {
    const names = WALKTHROUGH.map((w) => w.stage);
    for (const s of STAGE_ORDER) expect(names, `stage ${s.stage}`).toContain(s.stage);
  });
  it('lists every discovered command as walked or excluded, never both', () => {
    const walked = new Set(walkedTypes());
    const excluded = new Set(EXCLUDED.map((e) => e.type));
    for (const t of commands) expect(walked.has(t) || excluded.has(t), `${t} is in neither WALKTHROUGH nor EXCLUDED`).toBe(true);
    for (const t of walked) expect(excluded.has(t), `${t} is both walked and excluded`).toBe(false);
  });
  it('names only existing commands, with a reason, once', () => {
    const seen = new Set<string>();
    for (const e of EXCLUDED) {
      expect(e.reason.trim().length, `${e.type} reason`).toBeGreaterThan(0);
      expect(commands, `excluded ${e.type} is no command`).toContain(e.type);
      expect(seen.has(e.type), `${e.type} excluded twice`).toBe(false);
      seen.add(e.type);
    }
    for (const t of walkedTypes()) expect(commands, `walked ${t} is no command`).toContain(t);
  });
  it('excludes with SPEND exactly the unwalked commands whose riskClass is spend (V17-T02)', () => {
    for (const e of EXCLUDED.filter((x) => x.reason === SPEND)) expect(riskOf.get(e.type), `${e.type} is excluded as SPEND but its riskClass is not 'spend'`).toBe('spend');
    const walked = new Set(walkedTypes());
    const spendExcluded = new Set(EXCLUDED.filter((x) => x.reason === SPEND).map((x) => x.type));
    for (const [type, risk] of riskOf) if (risk === 'spend' && !walked.has(type)) expect(spendExcluded.has(type), `${type} has riskClass spend, is not walked and is not excluded as SPEND`).toBe(true);
  });
  it('excludes only for an allowed reason: spend, provider, OS, destroy or external process', () => {
    for (const r of new Set(EXCLUDED.map((e) => e.reason))) expect(ALLOWED_REASONS, `reason not allowed: ${r}`).toContain(r);
  });
  it('walks the story and prompt queries', () => {
    for (const q of ['shot.promptPreview', 'director.story', 'treatment.differ']) expect(walkedQueries()).toContain(q);
  });
  it('is written out in docs/film-workflow/WALKTHROUGH.md', () => {
    for (const w of WALKTHROUGH) {
      expect(doc, `heading ${w.stage}`).toContain(`## ${w.stage}`);
      for (const op of w.operations) expect(doc, op).toContain(`\`${op}\``);
      for (const q of w.queries) expect(doc, q).toContain(`\`${q}\``);
    }
    for (const e of EXCLUDED) expect(doc, e.type).toContain(`\`${e.type}\``);
  });
});
