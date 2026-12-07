// treatment.differ (V5-T06): registry sources, skips, example bypass.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { querySchemas, TreatmentDifferResultSchema } from '@kine/schema';
import { make } from '../lint/differ.test';
import { query } from './treatment-differ';

let dir: string;
const put = (name: string, content: string): string => {
  const root = join(dir, name);
  mkdirSync(join(root, 'context'), { recursive: true });
  writeFileSync(join(root, 'context/treatment.json'), content);
  return root;
};
const file = (t = make()) => JSON.stringify({ version: 1, source: 'llm', updatedAt: 1, treatment: t });

const run = (rows: { id: string; name: string; absPath: string }[], payload: { example?: ReturnType<typeof make> } = {}, mine: string | null = file()) => {
  const root = put('me', mine ?? '{bad');
  const orm = { select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ all: () => rows }) }) }) }) };
  const engine = {
    paths: { userData: dir },
    get: (k: string) => (k === 'appDb' ? { orm } : { current: (id: string) => (id === 'me' ? { root, db: { sqlite: { prepare: () => ({ get: () => ({ p: '{}' }) }) } } } : undefined) }),
  };
  const ctx = { client: { id: 'c', permissions: [] }, now: 1, projectId: 'me', engine } as never;
  return TreatmentDifferResultSchema.parse(query.handle(ctx, payload));
};

beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-differ-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('treatment.differ', () => {
  it('is registered on the project stream', () => {
    expect(query.stream).toBe('project');
    expect(querySchemas['treatment.differ']).toBeDefined();
  });
  it('returns nothing when this film has no treatment', () => {
    expect(run([], {}, null)).toEqual({ compared: 0, findings: [] });
  });
  it('compares one film of three (missing folder, invalid file, copy) and flags the copy', () => {
    const rows = [
      { id: 'me', name: 'Me', absPath: join(dir, 'me') },
      { id: 'gone', name: 'Gone', absPath: join(dir, 'gone') },
      { id: 'bad', name: 'Bad', absPath: put('bad', '{nope') },
      { id: 'copy', name: 'Copy', absPath: put('copy', file()) },
    ];
    const r = run(rows);
    expect(r.compared).toBe(1);
    expect(r.findings.map((f) => f.code)).toEqual(['copied_structure', 'similar_logline']);
    expect(r.findings[0]).toMatchObject({ against: { kind: 'film', projectId: 'copy', name: 'Copy' }, score: 1 });
  });
  it('uses an example instead of the registry', () => {
    const rows = [{ id: 'copy', name: 'Copy', absPath: put('copy', file()) }];
    const r = run(rows, { example: make({ logline: 'Two chefs race across Lisbon at dawn' }) });
    expect(r.compared).toBe(1);
    expect(r.findings.map((f) => f.code)).toEqual(['copied_structure']);
    expect(r.findings[0]?.against).toEqual({ kind: 'example' });
  });
});
