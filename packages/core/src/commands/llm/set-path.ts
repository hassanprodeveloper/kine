// `llm.setPath` (03 §3, Q-1-42, Q-1-103): store the override and announce it, then re-detect (core/llm/status.ts).
import { LlmSetPathPayloadSchema, BackendStatusSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { assertBackend } from './backend';

export const command = defineCommand({
  type: 'llm.setPath',
  payload: LlmSetPathPayloadSchema,
  result: BackendStatusSchema,
  stream: 'app',
  async handle(ctx, p) {
    assertBackend(ctx, p.backend);
    const { engine } = ctx;
    const settings = engine.get('settings');
    const events = engine.get('appEvents');
    // Write and `settings.updated` commit together (Q-1-95): listeners only see the committed value.
    events.transaction(
      (fn) => engine.get('appDb').sqlite.transaction(fn)(),
      () => {
        settings.set('llm.claude-cli', { ...settings.get('llm.claude-cli'), path: p.path });
        events.emit(
          [{ type: 'settings.updated', entityId: 'settings', data: { changes: { 'llm.claude-cli': settings.get('llm.claude-cli') } } }],
          ctx.commandId !== undefined ? { commandId: ctx.commandId } : {},
        );
      },
    );
    return engine.get('llmStatus').refresh();
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
