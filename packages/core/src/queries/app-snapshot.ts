import { AppSnapshotPayloadSchema, AppSnapshotResultSchema } from '@kine/schema';
import { credentials } from '../app/schema';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'app.snapshot',
  payload: AppSnapshotPayloadSchema,
  result: AppSnapshotResultSchema,
  stream: 'app',
  handle: (ctx) => {
    const { engine } = ctx;
    const settings = engine.get('settings').all();
    // Metadata columns only: ciphertext is never selected (12 §2).
    const rows = engine
      .get('appDb')
      .orm.select({
        provider: credentials.provider,
        kind: credentials.kind,
        last4: credentials.last4,
        status: credentials.status,
        testedAt: credentials.testedAt,
      })
      .from(credentials)
      .all();
    return {
      settings,
      // Q-1-76a: a short key stores last4 = ''.
      providers: rows.map((r) => ({ ...r, last4: r.last4 === '' ? null : r.last4 })),
      llm: settings['llm.status'],
      connectivity: null,
      ...(engine.boot.appVersion !== undefined ? { appVersion: engine.boot.appVersion } : {}),
      lastSeq: engine.get('appEvents').store.lastSeq(),
    };
  },
});
