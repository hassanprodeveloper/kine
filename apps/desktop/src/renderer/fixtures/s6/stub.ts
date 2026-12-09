// Stub engine port for S6 live fixtures (dev and test builds only): wraps `createStubPort` and answers the S6 queries and the
// `llm.detect` command from the S6 seed. Commands are recorded (and acknowledged with `null`) as in the base stub.
import type { ClientPort } from '@kine/schema/client';
import type { LiveSeed } from '../live/seed';
import { createStubPort, type StubPort } from '../live/stub-client';
import type { S6Seed } from './seed';

/** The seed's answer for a query, or undefined when the seed has none (as `answerQuery` does for the project queries). */
export function answerS6Query(seed: S6Seed, type: string): unknown {
  const set = (globalThis as { __kineS6Answers?: Record<string, unknown> }).__kineS6Answers;
  if (set !== undefined && type in set) return set[type];
  if (type === 'app.snapshot') return seed.app;
  // A keyed row's key was tested "just now" (providers-list.html), whenever the page is opened.
  if (type === 'provider.list') return { providers: seed.providers.map((r) => (r.testedAt === null ? r : { ...r, testedAt: Date.now() })) };
  if (type === 'catalog.models') return { models: seed.models ?? [], availability: [], optionSpecs: {} };
  if (type === 'skill.list') return seed.skills;
  if (type === 'skill.sources') return seed.skillSources ?? { skills: [], sources: [] };
  if (type === 'storage.freeSpace') return seed.freeSpace;
  if (type === 'projects.list') return { projects: [] };
  if (type === 'tracker.activity') return { running: seed.running ?? 0 };
  return undefined;
}

/** The seed's result for a command, or undefined (acknowledged with `null`). */
export function answerS6Command(seed: S6Seed, type: string, payload?: unknown): unknown {
  // A behavior spec may set `window.__kineS6Answers[type]` to answer a command (for example `{ paused: 'offline' }` for a key test).
  const set = (globalThis as { __kineS6Answers?: Record<string, unknown> }).__kineS6Answers;
  if (set !== undefined && type in set) return set[type];
  const name = (payload as { name?: string } | undefined)?.name ?? '';
  if (type === 'skill.save') return { name, warnings: [] };
  if (type === 'skill.duplicate') return { name: `${name}-copy` };
  if (type === 'skill.import') return { name: (payload as { path?: string } | undefined)?.path?.split('/').pop() ?? 'imported' };
  if (type === 'skill.delete') return { name };
  if (type === 'skill.scan') return { counts: { relevant: 0, hidden: 0, pending: 0 }, sources: seed.skillSources?.sources ?? [] };
  if (type === 'skill.addFromClaude') {
    const ids = (payload as { ids?: string[] } | undefined)?.ids ?? [];
    return { added: ids.map((id) => ({ id, name: id.split(':').pop() ?? id })), refused: [] };
  }
  if (type === 'skill.setRelevance') return { id: (payload as { id?: string } | undefined)?.id ?? '' };
  return type === 'llm.detect' ? seed.llmDetect : undefined;
}

// The base stub only reads project fields from its seed; S6 screens have none, so every project query answers "no seed".
const NO_PROJECT = {} as LiveSeed;

type Request = { kind: string; id: string; type?: string; payload?: unknown; stream?: string };

export function createS6StubPort(seed: S6Seed): StubPort {
  const inner = createStubPort(NO_PROJECT);
  const listeners = new Set<(m: unknown) => void>();
  const reply = (m: unknown): void => {
    queueMicrotask(() => {
      for (const cb of [...listeners]) cb(m);
    });
  };
  const port: ClientPort = {
    post(raw) {
      const m = raw as Request;
      if (m.kind === 'query' && answerS6Query(seed, m.type ?? '') !== undefined) {
        reply({ kind: 'result', id: m.id, ok: true, data: answerS6Query(seed, m.type ?? '') });
        return;
      }
      if (m.kind === 'command' && answerS6Command(seed, m.type ?? '', m.payload) !== undefined) {
        inner.commands.push({ type: m.type ?? '', payload: m.payload, stream: m.stream ?? 'app' });
        const data = answerS6Command(seed, m.type ?? '', m.payload);
        // `{ __refused: '<message>', __code?: '<providerCode>' }` answers the command with an engine refusal (a rejected key: S6-T04; a refused import: S6-T17).
        if (data !== null && typeof data === 'object' && '__refused' in data) {
          reply({ kind: 'result', id: m.id, ok: false, error: { code: 'internal', message: String((data as { __refused: unknown }).__refused), retryable: false, at: 0, ...('__code' in data ? { providerCode: String((data as { __code: unknown }).__code) } : {}) } });
          return;
        }
        reply({ kind: 'result', id: m.id, ok: true, data });
        return;
      }
      inner.post(raw);
    },
    onMessage(cb) {
      listeners.add(cb);
      const off = inner.onMessage(cb);
      return () => {
        listeners.delete(cb);
        off();
      };
    },
    onPortReset: (cb) => inner.onPortReset(cb),
  };
  return Object.assign(port, { commands: inner.commands });
}
