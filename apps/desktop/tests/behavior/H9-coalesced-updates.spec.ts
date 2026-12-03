import { expect, test } from '@playwright/test';
import type { Envelope, Stream } from '@kine/schema';
import { EventLog } from '../../../../packages/core/src/events/log';
import { MemoryEventStore } from '../../../../packages/core/src/events/memory-store';
import { FRAME_FLUSH_MS, StreamHub } from '../../../../packages/core/src/events/stream-hub';

// H9: studio card updates are coalesced to about 250 ms, one event per submission per frame (headless, no page).
test('H9 a burst of studio updates reaches the renderer as one merged event per ~250 ms frame', () => {
  let pending: (() => void) | undefined;
  const timers = { setTimeout: (cb: () => void) => ((pending = cb), 1), clearTimeout: () => void (pending = undefined) };
  const log = new EventLog(new MemoryEventStore(), { clock: { now: () => 1000 } });
  const hub = new StreamHub({ timers });
  const stream: Stream = 'app';
  hub.addStream(stream, log);
  const msgs: Envelope[] = [];
  hub.subscribe(stream, null, { send: (m) => void msgs.push(m) });
  expect(FRAME_FLUSH_MS).toBe(250);
  for (const refineState of ['pending', 'running', 'done'] as const) {
    log.transaction((f) => f(), () => log.emit([{ type: 'studio.updated', entityId: 's1', data: { refineState } }], {}));
  }
  expect(msgs).toHaveLength(0);
  pending?.();
  expect(msgs).toHaveLength(1);
  const f = msgs[0];
  if (f?.kind !== 'frame') throw new Error('expected a frame');
  expect(f.events).toHaveLength(1);
  expect(f.events[0]?.data).toEqual({ refineState: 'done' });
});
