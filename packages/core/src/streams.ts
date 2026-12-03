// StreamRegistry (Q-1-21, 03 §5): maps stream names to journals. 1.06 provides the registry;
// the `app` provider is registered by 1.08b, `project` by 1.17.
import type { Frame, Stream } from '@kine/schema';

export type StreamKindPrefix = 'app' | 'project';

/** Where a journal pushes what a subscriber should see. */
export interface StreamSink {
  /** Subscribing client (Q-1-63): lets the event hub flush that client's command-caused events at once (03 §2). */
  readonly clientId?: string;
  frame(f: Frame): void;
  /** Cursor no longer replayable (03 §5): the client must re-query the snapshot. */
  reset(reason: 'compacted' | 'schema'): void;
}

export interface StreamJournal {
  /** Replay events after `afterSeq` (null = live only), then deliver live frames. Returns unsubscribe. */
  subscribe(afterSeq: number | null, sink: StreamSink): () => void;
}

/** Returns the journal for a concrete stream, or undefined when this provider cannot serve it. */
export type StreamProvider = (stream: Stream) => StreamJournal | undefined;

export interface StreamRegistry {
  register(prefix: StreamKindPrefix, provider: StreamProvider): void;
  journalFor(stream: Stream): StreamJournal | undefined;
}

declare module './modules' {
  interface EngineServices {
    streams: StreamRegistry;
  }
}

export function createStreamRegistry(): StreamRegistry {
  const providers: Record<StreamKindPrefix, StreamProvider | undefined> = {
    app: undefined,
    project: undefined,
  };
  return {
    register(prefix, provider) {
      if (providers[prefix] !== undefined) throw new Error(`stream provider already registered: ${prefix}`);
      providers[prefix] = provider;
    },
    journalFor(stream) {
      const prefix: StreamKindPrefix = stream === 'app' ? 'app' : 'project';
      return providers[prefix]?.(stream);
    },
  };
}
