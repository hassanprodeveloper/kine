// shot.check (V14-T10, DL-10, DL-50): one llm_run, zod-valid issues readable by llm.runResult; nothing runs without the command.
import { describe, expect, it } from 'vitest';
import { PreflightCheckOutputSchema } from '@kine/schema';
import { discoverCommands } from '../registry';
import { discoverQueries } from '../../queries/registry';
import { bootLlm, SHOT_ID, useTempDir, type Result } from '../llm-boot.testlib';
import * as mod from './check';

useTempDir('kine-shotcheck-');
const OUT = { ok: false, issues: [{ type: 'content_risk', severity: 'medium', note: 'The word "blood" may trip filters.', field: 'subjectAction' }] };

describe('shot.check', () => {
  it('is registered, project stream, safe with no spend', () => {
    expect(discoverCommands().get('shot.check')?.stream).toBe('project');
    expect(mod.meta).toMatchObject({ riskClass: 'safe', spend: 'none' });
    expect(discoverQueries().has('llm.runResult')).toBe(true);
  });

  it('nothing runs without the command', async () => {
    const r = await bootLlm([{ kind: 'ok', output: OUT }], null);
    expect(r.sql.prepare("SELECT COUNT(*) n FROM llm_run WHERE step = 'preflight.check'").get()).toEqual({ n: 0 });
    expect(r.backend.calls).toHaveLength(0);
  });

  it('creates one llm_run with step preflight.check and returns zod-valid issues', async () => {
    const r = await bootLlm([{ kind: 'ok', output: OUT }], null);
    const res = await r.call('shot.check', { shotId: SHOT_ID });
    expect(res.ok, JSON.stringify(res)).toBe(true);
    const { runId } = (res as Extract<Result, { ok: true }>).data as { runId: string };
    expect(r.sql.prepare("SELECT step FROM llm_run WHERE id = ?").all(runId)).toEqual([{ step: 'preflight.check' }]);
    expect(r.sql.prepare('SELECT COUNT(*) n FROM llm_run').get()).toEqual({ n: 1 });
    const req = r.backend.calls[0]!.req!;
    expect(req.user).toContain('Black-and-white noir.');
    expect(req.user).toContain('A fox runs');
    expect(req.user).toContain('Ana');
    const q = await r.query('llm.runResult', { runId });
    const data = (q as Extract<Result, { ok: true }>).data;
    expect(PreflightCheckOutputSchema.safeParse(data).success).toBe(true);
    expect(data).toEqual(OUT);
    expect(r.counts()).toEqual({ takes: 1, attempts: 0, jobs: 0 });
  });

  it('refuses an unknown shot; llm.runResult is null for an unknown run', async () => {
    const r = await bootLlm([], null);
    expect((await r.call('shot.check', { shotId: '01JZZZZZZZZZZZZZZZZZZZZZZ9' })).ok).toBe(false);
    expect(((await r.query('llm.runResult', { runId: 'nope' })) as Extract<Result, { ok: true }>).data).toBeNull();
  });
});
