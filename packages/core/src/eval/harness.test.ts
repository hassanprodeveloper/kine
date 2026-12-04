import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parsePromptSwitches, parseStylePolicyJson } from '@kine/schema';
import { openProjectDb } from '../project/db';
import { writeReviewRecord } from '../review/record';
import { EVAL_CASES } from './cases';
import { RunConfigSchema, type RunConfig } from './config';
import { quoteRun } from './budget';
import { cellsOf, collectRun, createEvalRig, prepareRun } from './harness';
import { EVAL_SETTINGS } from './settings';
import { resultsMarkdown } from './table';

const migrations = resolve(__dirname, '../../../../migrations/project');
let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-eval-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const config = (over: Record<string, unknown> = {}): RunConfig =>
  RunConfigSchema.parse({
    mode: 'ci',
    outDir: join(dir, 'out'),
    videoModelId: 'seedance-2.0',
    imageModelId: 'seedream-5.0-lite',
    cap: { amount: 1000, unit: 'test' },
    prices: { 'seedance-2.0': { amount: 1, unit: 'test', source: 'https://example.invalid/x' }, 'seedream-5.0-lite': { amount: 1, unit: 'test', source: 'https://example.invalid/x' } },
    ...over,
  });

describe('config', () => {
  it('defaults takesPerCell to 2 and bounds it 1–5', () => {
    expect(config().takesPerCell).toBe(2);
    expect(() => config({ takesPerCell: 6 })).toThrow();
    expect(() => config({ cap: { amount: -1, unit: 'x' } })).toThrow();
  });
});

describe('cellsOf', () => {
  it('gives case × setting in a stable order', () => {
    const cells = cellsOf(config());
    expect(cells.map((c) => c.cellId)).toEqual(EVAL_CASES.flatMap((c) => EVAL_SETTINGS.map((s) => `${c.id}__${s.id}`)));
    expect(cells.map((c) => c.cellId)).toEqual(cellsOf(config()).map((c) => c.cellId));
  });
  it('honours filters and names an unknown id', () => {
    expect(cellsOf(config({ cases: [EVAL_CASES[0]!.id], settings: ['baseline'] }))).toHaveLength(1);
    expect(() => cellsOf(config({ cases: ['nope'] }))).toThrow(/nope/);
    expect(() => cellsOf(config({ settings: ['nada'] }))).toThrow(/nada/);
  });
});

describe('budget refusal', () => {
  it('writes nothing when the quote is not confirmed or a price is missing', async () => {
    const rig = await createEvalRig(join(dir, 'rig'));
    try {
      const cfg = config();
      await expect(prepareRun(rig, cfg, null)).rejects.toMatchObject({ message: expect.stringContaining('not_confirmed') });
      await expect(prepareRun(rig, config({ prices: {} }), 1)).rejects.toMatchObject({ message: expect.stringContaining('price_missing') });
      expect(existsSync(cfg.outDir)).toBe(false);
    } finally {
      await rig.stop();
    }
  }, 60_000);
});

describe('ci path', () => {
  it('prepares one folder per cell, reads reviews back, and makes no provider call', async () => {
    const cfg = config();
    const rig = await createEvalRig(join(dir, 'rig'));
    let prepared;
    try {
      prepared = await prepareRun(rig, cfg, quoteRun(cfg, cellsOf(cfg)).amount);
      expect(rig.hostCalls.spawn).toBe(0);
    } finally {
      await rig.stop();
    }
    const cells = cellsOf(cfg);
    expect(prepared.cells).toHaveLength(cells.length);

    for (const cell of cells) {
      expect(existsSync(join(cell.root, 'project.db'))).toBe(true);
      const db = openProjectDb(cell.root, { migrationsFolder: migrations });
      try {
        const q = (sql: string) => db.sqlite.prepare(sql).all() as Record<string, string>[];
        expect(q('SELECT name FROM subject ORDER BY name').map((r) => r.name)).toEqual(cell.evalCase.subjects.map((s) => s.name).sort());
        expect(q('SELECT bible_json AS b FROM scene')[0]!.b).toContain(cell.evalCase.scene.bible.place);
        expect(q('SELECT id FROM shot')).toHaveLength(1);
        const proj = db.sqlite.prepare('SELECT settings_json AS s, style_policy_json AS p FROM project').get() as { s: string; p: string | null } | undefined;
        expect(parsePromptSwitches(JSON.parse(proj!.s))).toEqual(cell.setting.promptSwitches);
        expect(parseStylePolicyJson(proj!.p)).toEqual(cell.setting.stylePolicy);
      } finally {
        db.close();
      }
      const p = prepared.cells.find((c) => c.cellId === cell.cellId)!;
      if (cell.setting.promptSwitches.constantsBlock) expect(p.promptPreview).toContain('Scene constants:');
      else expect(p.promptPreview).not.toContain('Scene constants:');
      if (cell.setting.promptSwitches.constantsBlock) expect(p.promptPreview).toContain(cell.evalCase.scene.bible.place);
    }

    const fresh = collectRun(cfg);
    expect(fresh.every((r) => r.status === (r.hypothesis === 'H2' ? 'not measurable' : 'not run') && r.takesReviewed === 0 && r.passRate === null)).toBe(true);

    const target = cells[0]!;
    const db = openProjectDb(target.root, { migrationsFolder: migrations });
    try {
      const card = db.sqlite.prepare("SELECT id FROM card WHERE kind = 'shot_video'").get() as { id: string };
      db.sqlite.prepare("INSERT INTO take (id, card_id, number, variant_index, kind, request_json, status, created_at) VALUES ('tk1', ?, 1, 0, 'draft', '{}', 'ready', 1)").run(card.id);
      writeReviewRecord(db.sqlite, 'tk1', { review: { scores: { identity: 4, action: 4, camera: 3, look: 5, technical: 4 }, pass: true, summary: 's', issueIds: [], runId: 'r', reviewedAt: 5 } });
    } finally {
      db.close();
    }
    const rows = collectRun(cfg);
    expect(rows[0]).toMatchObject({ cellId: target.cellId, status: 'ok', takesReviewed: 1, passRate: 1, qcErrors: 0, meanScores: { identity: 4, action: 4, camera: 3, look: 5, technical: 4 } });
    expect(rows.slice(1).every((r) => r.status === (r.hypothesis === 'H2' ? 'not measurable' : 'not run'))).toBe(true);
    expect(resultsMarkdown(rows)).toBe(resultsMarkdown(collectRun(cfg)));
  }, 60_000);
});
