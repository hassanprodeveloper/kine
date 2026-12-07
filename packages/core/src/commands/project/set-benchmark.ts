// project.setBenchmark (V3-T06, DL-111 (6)): stores the benchmark note; both parts empty clears it (`benchmark_json` null).
// Redoes nothing: no job, no attempt, no llm_run. The film preamble reads it on the next step.
import { ProjectSetBenchmarkPayloadSchema, ProjectSetBenchmarkResultSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'project.setBenchmark',
  payload: ProjectSetBenchmarkPayloadSchema,
  result: ProjectSetBenchmarkResultSchema,
  stream: 'project',
  handle(ctx, { learn, avoid }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT id FROM project').get() as { id: string };
      const benchmark = learn === '' && avoid === '' ? null : { learn, avoid };
      tx.sqlite.prepare('UPDATE project SET benchmark_json = ?, updated_at = ?').run(benchmark === null ? null : JSON.stringify(benchmark), ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data: { benchmark } }], emitCtx);
      return {};
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
