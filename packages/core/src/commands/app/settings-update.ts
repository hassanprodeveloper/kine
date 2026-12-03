import { SettingsUpdatePayloadSchema, SettingsUpdateResultSchema, type AppSettings, type AppSettingsKey } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'settings.update',
  payload: SettingsUpdatePayloadSchema,
  result: SettingsUpdateResultSchema,
  stream: 'app',
  handle(ctx, { patch }) {
    const { engine } = ctx;
    const settings = engine.get('settings');
    const events = engine.get('appEvents');
    return events.transaction(
      (fn) => engine.get('appDb').sqlite.transaction(fn)(),
      () => {
        // Unknown keys and bad values were rejected by the payload schema; `set` re-validates the merged value.
        // Object-valued settings merge field by field so a patch never drops fields it does not mention.
        // An array value (`models.disabled`) replaces the stored one whole.
        // `dev.flags` is a record, so it merges per flag: `{ flag: false }` turns that flag off, other flags stay.
        const changes: Record<string, unknown> = {};
        const entries = Object.entries(patch) as [AppSettingsKey, unknown][];
        for (const [key, value] of entries) {
          if (value === undefined) continue;
          const cur: unknown = settings.get(key);
          const merged =
            typeof value === 'object' && value !== null && !Array.isArray(value) && typeof cur === 'object' && cur !== null
              ? { ...cur, ...value }
              : value;
          // cast: key and value come from the same patch entry; the per-key type is enforced by SettingsPatchSchema
          (settings.set as (k: AppSettingsKey, v: unknown) => void)(key, merged);
          changes[key] = settings.get(key);
        }
        if (Object.keys(changes).length > 0)
          events.emit(
            [{ type: 'settings.updated', entityId: 'settings', data: { changes: changes as Partial<AppSettings> } }],
            ctx.commandId !== undefined ? { commandId: ctx.commandId } : {},
          );
        return { settings: settings.all() };
      },
    );
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
