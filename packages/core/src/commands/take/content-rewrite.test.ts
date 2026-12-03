// take.contentRewrite (V14-T10): only after content_rejected; proposes, never saves or submits; accepting through shot.update
// writes spec_json and prompt_override and creates no take, attempt or job.
import { describe, expect, it } from 'vitest';
import { ContentRewriteOutputSchema } from '@kine/schema';
import { discoverCommands } from '../registry';
import { minimalShotSpec } from '../shot/create';
import { bootLlm, SHOT_ID, TAKE_ID, useTempDir, type Result } from '../llm-boot.testlib';
import * as mod from './content-rewrite';

useTempDir('kine-rewrite-');
const spec = { ...minimalShotSpec('A fox runs softly', 5), mood: 'calm' };
const OUT = { spec, prompt: 'A fox runs softly through snow', changeNote: 'Removed the violent wording.' };

describe('take.contentRewrite', () => {
  it('is registered, project stream, safe with no spend', () => {
    expect(discoverCommands().get('take.contentRewrite')?.stream).toBe('project');
    expect(mod.meta).toMatchObject({ riskClass: 'safe', spend: 'none' });
  });

  it('is refused when the take did not fail with content_rejected (no run)', async () => {
    for (const code of [null, 'provider_error']) {
      const r = await bootLlm([{ kind: 'ok', output: OUT }], code);
      const res = await r.call('take.contentRewrite', { takeId: TAKE_ID });
      expect(res.ok).toBe(false);
      expect(r.sql.prepare('SELECT COUNT(*) n FROM llm_run').get()).toEqual({ n: 0 });
    }
  });

  it('proposes a rewrite after content_rejected; accepting via shot.update creates no take, attempt or job', async () => {
    const r = await bootLlm([{ kind: 'ok', output: OUT }], 'content_rejected');
    const before = r.counts();
    const res = await r.call('take.contentRewrite', { takeId: TAKE_ID });
    expect(res.ok, JSON.stringify(res)).toBe(true);
    const { runId } = (res as Extract<Result, { ok: true }>).data as { runId: string };
    expect(r.sql.prepare('SELECT step FROM llm_run WHERE id = ?').all(runId)).toEqual([{ step: 'content.rewrite' }]);
    expect(r.counts()).toEqual(before);
    const shotBefore = r.sql.prepare('SELECT spec_json, prompt_override FROM shot WHERE id = ?').get(SHOT_ID);
    expect(shotBefore).toEqual({ spec_json: '{"subjectAction":"A fox runs"}', prompt_override: null });
    const proposal = ((await r.query('llm.runResult', { runId })) as Extract<Result, { ok: true }>).data;
    expect(ContentRewriteOutputSchema.safeParse(proposal).success).toBe(true);
    expect(r.backend.calls[0]!.req!.user).toContain('rejected');
    const acc = await r.call('shot.update', { shotId: SHOT_ID, spec: OUT.spec, prompt: OUT.prompt });
    expect(acc.ok).toBe(true);
    const row = r.sql.prepare('SELECT spec_json, prompt_override, duration_sec FROM shot WHERE id = ?').get(SHOT_ID) as { spec_json: string; prompt_override: string; duration_sec: number };
    expect(JSON.parse(row.spec_json)).toMatchObject({ mood: 'calm', durationSec: 5, subjectAction: 'A fox runs softly through snow' });
    expect(row.prompt_override).toBe(OUT.prompt);
    expect(r.counts()).toEqual(before);
  });
});
