import { OnboardingCompletePayloadSchema, OnboardingCompleteResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'onboarding.complete',
  payload: OnboardingCompletePayloadSchema,
  result: OnboardingCompleteResultSchema,
  stream: 'app',
  handle(ctx) {
    const { engine } = ctx;
    const settings = engine.get('settings');
    // Re-running the wizard (or a retried command) keeps the first completion time and emits nothing.
    const existing = settings.get('onboarding.completedAt');
    if (existing !== null) return { completedAt: existing };
    const events = engine.get('appEvents');
    return events.transaction(
      (fn) => engine.get('appDb').sqlite.transaction(fn)(),
      () => {
        settings.set('onboarding.completedAt', ctx.now);
        events.emit(
          [{ type: 'settings.updated', entityId: 'settings', data: { changes: { 'onboarding.completedAt': ctx.now } } }],
          ctx.commandId !== undefined ? { commandId: ctx.commandId } : {},
        );
        return { completedAt: ctx.now };
      },
    );
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
