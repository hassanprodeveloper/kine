// Project module (Task 1.17): provides the `projects` service and registers the `project` stream
// prefix with the engine's stream registry (03 §5).
import { hostname } from 'node:os';
import { join } from 'node:path';
import { ulid } from 'ulid';
import { StreamHub, type HubSink } from '../events/stream-hub';
import { defineModule } from '../modules';
import type { StreamProvider, StreamSink } from '../streams';
import { makeRegistryPathResolver } from './registry-path';
import { createProjectService, type ProjectService } from './service';

declare module '../modules' {
  interface EngineServices {
    projects: ProjectService;
  }
}

/** Fallback when main did not pass `boot.appVersion` (Q-1-77). */
const APP_VERSION_UNKNOWN = 'unknown';

/** Adapts the hub's sink (`send(envelope)`) to the registry's `StreamSink` (Q-1-61, Q-1-63). */
export function toHubSink(sink: StreamSink): HubSink {
  return {
    ...(sink.clientId !== undefined ? { clientId: sink.clientId } : {}),
    send(m) {
      if (m.kind === 'frame') sink.frame({ stream: m.stream, fromSeq: m.fromSeq, toSeq: m.toSeq, events: m.events });
      else sink.reset(m.reason);
    },
  };
}

export const projectModule = defineModule({
  id: 'project',
  dependsOn: ['app-db'],
  init(ctx) {
    const hub = new StreamHub({ timers: ctx.host.timers });
    const service = createProjectService({
      appDb: ctx.get('appDb'),
      clock: ctx.host.clock,
      timers: ctx.host.timers,
      hub,
      migrationsFolder: join(ctx.paths.migrations, 'project'),
      nativeBinding: ctx.boot.nativeBinding,
      resolvePath: makeRegistryPathResolver(ctx.paths),
      lockEnv: { appInstanceId: ulid(), hostname: hostname(), pid: process.pid, appVersion: ctx.boot.appVersion ?? APP_VERSION_UNKNOWN },
    });
    ctx.provide('projects', service);

    const provider: StreamProvider = (stream) => {
      if (stream === 'app') return undefined;
      const open = service.current(stream.slice('project:'.length));
      if (open === undefined) return undefined;
      return { subscribe: (afterSeq, sink) => hub.subscribe(stream, afterSeq, toHubSink(sink)) };
    };
    ctx.get('streams').register('project', provider);
  },
  stop(ctx) {
    if (ctx.has('projects')) ctx.get('projects').closeAll();
  },
});

export default projectModule;
