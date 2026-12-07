// shot.fixIssues (03 §3, 08 §7, DL-131 (2)(4)): Claude rewrites only the spec fields the chosen issues name. The run is recorded on
// the scene's Shots node; the patch is merged over `spec_json` in one transaction after the step succeeded (no write when the backend
// is unavailable), cut 1 of a one-cut shot follows (DL-113), `prompt_override` is never written. Undo restores the previous spec.
import { ShotFixIssuesPayloadSchema, ShotFixIssuesResultSchema, ShotSpecSchema } from '@kine/schema';
import { readCuts, writeCuts } from '../../domain/shot-cuts';
import { resolveVideoModelFor } from '../../domain/video-model';
import { KineErrorException, kineError } from '../../errors';
import { recordInverse } from '../../history/stack';
import { FIX_FORBIDDEN_FIELDS, SHOT_FIX_ISSUES_STEP_ID, type ShotFixIssuesInput, type ShotFixIssuesOutput } from '../../llm/steps/shot-fix-issues';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

type Issue = { message: string; field?: string | undefined };
const SPEC_FIELDS = Object.keys(ShotSpecSchema.shape).filter((k) => !(FIX_FORBIDDEN_FIELDS as readonly string[]).includes(k));

/** The spec fields an issue names: its `field`, or a field's name written in its message (camelCase or spaced, any case). */
const wordIn = (text: string, w: string): boolean => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(text);

function namedFields(issues: Issue[]): string[] {
  const words = (k: string): string => k.replace(/([A-Z])/g, ' $1').toLowerCase();
  return SPEC_FIELDS.filter((k) => issues.some((i) => i.field === k || wordIn(i.message, k) || wordIn(i.message, words(k))));
}

interface Snap { specJson: string; cuts: Record<string, unknown>[] }
type Sql = { prepare(sql: string): { all(...a: unknown[]): unknown[]; get(...a: unknown[]): unknown; run(...a: unknown[]): unknown } };
const snapshot = (sqlite: Sql, shotId: string): Snap => ({
  specJson: (sqlite.prepare('SELECT spec_json FROM shot WHERE id = ?').get(shotId) as { spec_json: string }).spec_json,
  cuts: sqlite.prepare('SELECT * FROM shot_cut WHERE shot_id = ? ORDER BY ord').all(shotId) as Record<string, unknown>[],
});

/** Puts a snapshot's spec_json and cut rows back, in one transaction. */
function restore(open: ReturnType<typeof openUnlockedProject>, shotId: string, snap: Snap): void {
  open.tx((tx) => {
    tx.sqlite.prepare('UPDATE shot SET spec_json = ? WHERE id = ?').run(snap.specJson, shotId);
    tx.sqlite.prepare('DELETE FROM shot_cut WHERE shot_id = ?').run(shotId);
    for (const c of snap.cuts) {
      const cols = Object.keys(c);
      tx.sqlite.prepare(`INSERT INTO shot_cut (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((k) => c[k]));
    }
    open.events.emit([{ type: 'shot.upserted', entityId: shotId, data: { spec: JSON.parse(snap.specJson) as Record<string, unknown> } }]);
  });
}

export const command = defineCommand({
  type: 'shot.fixIssues',
  payload: ShotFixIssuesPayloadSchema,
  result: ShotFixIssuesResultSchema,
  stream: 'project',
  async handle(ctx, { shotId, issues }) {
    const open = openUnlockedProject(ctx);
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const row = sqlite.prepare('SELECT scene_id, spec_json, prompt_override, model_id FROM shot WHERE id = ?').get(shotId) as
      | { scene_id: string; spec_json: string; prompt_override: string | null; model_id: string | null }
      | undefined;
    if (row === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
    const node = sqlite.prepare('SELECT id FROM node WHERE idem_key = ?').get(`shots:${row.scene_id}`) as { id: string } | undefined;
    if (node === undefined) throw kineError('invalid_request', `scene ${row.scene_id} has no Shots node`, { at: ctx.now });
    const prompt = resolveVideoModelFor(ctx.engine, sqlite, row.model_id).capabilities.prompt;
    const subjects = sqlite.prepare("SELECT id, name FROM subject WHERE kind = 'character' AND deleted_at IS NULL ORDER BY id").all() as { id: string; name: string }[];
    const input: ShotFixIssuesInput = {
      shotId,
      nodeId: node.id,
      specJson: row.spec_json,
      promptOverride: row.prompt_override,
      issues,
      fixableFields: namedFields(issues),
      capability: { promptMaxChars: prompt.maxChars, ...(prompt.recommendedChars === undefined ? {} : { promptRecommendedChars: prompt.recommendedChars }) },
      subjects,
    };
    const result = await ctx.engine.get('llmRunner').runStep<ShotFixIssuesOutput>(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: SHOT_FIX_ISSUES_STEP_ID, nodeId: node.id, skillsTargetId: shotId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    const { spec: patch, overrideProposal, unresolved } = result.output;
    const changedFields: string[] = [];
    open.tx((tx) => {
      const cur = tx.sqlite.prepare('SELECT spec_json FROM shot WHERE id = ?').get(shotId) as { spec_json: string } | undefined;
      if (cur === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
      const old = JSON.parse(cur.spec_json) as Record<string, unknown>;
      const before = snapshot(tx.sqlite, shotId);
      const merged: Record<string, unknown> = { ...old };
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) continue;
        if (JSON.stringify(old[k]) !== JSON.stringify(v)) changedFields.push(k);
        merged[k] = v;
      }
      if (changedFields.length === 0) return;
      tx.sqlite.prepare('UPDATE shot SET spec_json = ? WHERE id = ?').run(JSON.stringify(merged), shotId);
      const cuts = readCuts(tx.sqlite, shotId);
      const full = ShotSpecSchema.safeParse(merged);
      const oneCut = cuts !== null && cuts.length === 1;
      if (oneCut && full.success) {
        // DL-113: a one-cut shot's cut follows the new spec; a multi-cut shot's cuts are the source and stay as they are.
        const s = full.data;
        writeCuts(tx, shotId, [{ ...cuts[0]!, framing: s.shotSize, angle: s.cameraAngle, move: s.cameraMovement, action: s.subjectAction === '' ? cuts[0]!.action : s.subjectAction, refs: s.references }]);
      }
      // Undo/redo write the stored spec_json and cut rows back directly (spec only on a multi-cut shot: its cuts were never touched).
      const after = snapshot(tx.sqlite, shotId);
      recordInverse(open, 'shot.fixIssues', { type: 'shot.fixIssues', payload: null, apply: () => restore(open, shotId, before) }, { type: 'shot.fixIssues', payload: null, apply: () => restore(open, shotId, after) });
      open.events.emit([{ type: 'shot.upserted', entityId: shotId, data: { spec: merged } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
    });
    return { shotId, changedFields, unresolved, overrideProposal: overrideProposal ?? null };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
