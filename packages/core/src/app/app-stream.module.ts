// App stream wiring (03 §2/§5, Q-1-21, Q-1-79): the app.db event log, its stream provider and
// the command journal the engine consults for `commandId` replay.
import { StreamHub, type HubSink } from '../events/stream-hub';
import { EventLog } from '../events/log';
import { SqliteCommandJournal, type CommandJournal } from '../events/command-journal';
import { SqliteEventStore } from '../events/sqlite-store';
import { defineModule } from '../modules';
import { Agent } from 'undici';
import { startUpdateCheck, type UpdateCheck } from './update-check';
import type { StreamJournal, StreamSink } from '../streams';

export interface CommandJournals {
  for(stream: 'app' | 'project', projectId?: string): CommandJournal | undefined;
}

declare module '../modules' {
  interface EngineServices {
    /** Optional: per-stream command journals used by the engine for replay (Q-1-79). */
    commandJournals: CommandJournals;
  }
}

/** Adapts the hub's `HubSink` to the engine's `StreamSink`, passing `clientId` through (Q-1-63). */
function toHubSink(sink: StreamSink): HubSink {
  return {
    ...(sink.clientId !== undefined ? { clientId: sink.clientId } : {}),
    send(msg) {
      if (msg.kind === 'frame') {
        sink.frame({ stream: msg.stream, fromSeq: msg.fromSeq, toSeq: msg.toSeq, events: msg.events });
      } else sink.reset(msg.reason);
    },
  };
}

/** `owner/repo` of the public Kine repo (V15-T02). Root package.json has no `repository` yet (GATE-PUBLIC), so the update check stays off. */
export const RELEASE_REPO: string | null = null;

let updateCheck: UpdateCheck | undefined;

export const appStreamModule = defineModule({
  id: 'app-stream',
  dependsOn: ['app-db'],
  init(ctx) {
    const { sqlite } = ctx.get('appDb');
    const log = new EventLog(new SqliteEventStore(sqlite), { clock: ctx.host.clock });
    const journal = new SqliteCommandJournal(sqlite);
    const hub = new StreamHub({ timers: ctx.host.timers });
    hub.addStream('app', log);
    ctx.provide('appEvents', log);
    ctx.provide('commandJournals', { for: (stream) => (stream === 'app' ? journal : undefined) });
    ctx.get('streams').register('app', (stream): StreamJournal | undefined =>
      stream === 'app'
        ? { subscribe: (afterSeq, sink) => hub.subscribe('app', afterSeq, toHubSink(sink)) }
        : undefined,
    );
  },
  start(ctx) {
    const events = ctx.get('appEvents');
    const { sqlite } = ctx.get('appDb');
    const settings = ctx.get('settings');
    updateCheck = startUpdateCheck({
      appVersion: ctx.boot.appVersion ?? '0.0.0',
      repo: RELEASE_REPO,
      getSettings: () => ({ 'updates.check': settings.get('updates.check'), 'updates.channel': settings.get('updates.channel') }),
      clock: ctx.host.clock,
      timers: ctx.host.timers,
      http: new Agent(),
      onUpdate: (data) => events.transaction((fn) => sqlite.transaction(fn)(), () => events.emit([{ type: 'app.updateAvailable', entityId: 'app', data }])),
    });
  },
  stop() {
    updateCheck?.stop();
    updateCheck = undefined;
  },
});

export default appStreamModule;
