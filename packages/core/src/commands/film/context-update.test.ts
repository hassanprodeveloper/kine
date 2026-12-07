// filmContext.update (V17-T11, A-V17-3): propose stores nothing; write adds one revision; film.context reads the newest.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { discoverCommands } from '../registry';
import { bootLlm, useTempDir, type Result } from '../llm-boot.testlib';
import * as mod from './context-update';

useTempDir('kine-fctx-');
const OUT = { markdown: '# Film context\n\n## Scenes\n\nS001', changeSummary: 'Added the scene.' };
const data = (r: Result): unknown => (r as Extract<Result, { ok: true }>).data;

describe('filmContext.update', () => {
  it('is registered, project stream, safe with no spend', () => {
    expect(discoverCommands().get('filmContext.update')?.stream).toBe('project');
    expect(mod.meta).toMatchObject({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('propose returns a runId, the result parses, and nothing is stored', async () => {
    const r = await bootLlm([{ kind: 'ok', output: OUT }], null);
    r.sql.exec("UPDATE look SET locked_at = 1 WHERE id = 'l1'; UPDATE scene SET approved_at = 1, slugline = 'INT. HALL - DAY', summary = 'A letter.' WHERE id = 's1'");
    const res = await r.call('filmContext.update', { mode: 'propose' });
    expect(res.ok, JSON.stringify(res)).toBe(true);
    const { runId } = data(res) as { runId: string };
    expect(r.sql.prepare("SELECT step FROM llm_run WHERE id = ?").all(runId)).toEqual([{ step: 'filmContext.update' }]);
    expect(data(await r.query('llm.runResult', { runId }))).toEqual(OUT);
    expect(r.sql.prepare('SELECT COUNT(*) n FROM film_context_rev').get()).toEqual({ n: 0 });
    expect(r.backend.calls[0]!.req!.user).toContain('Ana: Day');
    expect(r.backend.calls[0]!.req!.user).toContain('S001 INT. HALL - DAY: A letter.');
    expect(data(await r.query('film.context', {}))).toBeNull();
  });

  it.each(['llm', 'user'] as const)('write with source %s adds one revision (file, history file, row)', async (source) => {
    const r = await bootLlm([], null);
    const root = (r.sql.prepare('PRAGMA database_list').all() as { file: string }[])[0]!.file.replace(/[^/]+$/, '');
    const res = await r.call('filmContext.update', { mode: 'write', markdown: '  # Film\n\none two three  ', source });
    expect(data(res)).toEqual({ rev: 1, words: 5 });
    expect(r.sql.prepare('SELECT source FROM film_context_rev').all()).toEqual([{ source }]);
    expect(existsSync(join(root, 'context/history/001.md'))).toBe(true);
    expect(readdirSync(join(root, 'context/history'))).toEqual(['001.md']);
    expect(data(await r.query('film.context', {}))).toEqual({ markdown: '# Film\n\none two three\n', rev: 1, source });
  });

  it('a second write is the newest; 2,600 words succeed with words > 2500; empty is refused', async () => {
    const r = await bootLlm([], null);
    await r.call('filmContext.update', { mode: 'write', markdown: 'first', source: 'user' });
    const big = Array.from({ length: 2600 }, (_, i) => `w${i}`).join(' ');
    const res = data(await r.call('filmContext.update', { mode: 'write', markdown: big, source: 'llm' })) as { rev: number; words: number };
    expect(res.rev).toBe(2);
    expect(res.words).toBeGreaterThan(2500);
    expect(((await r.query('film.context', {})) as Extract<Result, { ok: true }>).data).toMatchObject({ rev: 2, source: 'llm' });
    expect((await r.call('filmContext.update', { mode: 'write', markdown: '   ', source: 'user' })).ok).toBe(false);
  });
});
