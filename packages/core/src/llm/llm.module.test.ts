import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEngine } from '../engine';
import appDbModule from '../app/app-db.module';
import { NodeProcessRunner } from '../host/node-process';
import { defineModule } from '../modules';
import llmModule from './llm.module';

const FAKE = fileURLToPath(new URL('../../../../tooling/fake-claude/claude', import.meta.url));
const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-llmmod-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('llm module wiring (Q-1-103)', () => {
  it('the claude-cli settings (model, effort, inheritUserConfig) reach the spawned argv', async () => {
    const log = join(dir, 'calls.ndjson');
    process.env.KINE_FAKE_CLAUDE_LOG = log;
    process.env.KINE_FAKE_CLAUDE_STATE = join(dir, 'state');
    let backend!: ReturnType<ReturnType<typeof llmRegistryOf>['default']>;
    let settings!: { set(k: 'llm.claude-cli', v: unknown): void };
    const llmRegistryOf = (c: { get(k: 'llmRegistry'): import('./registry').LlmRegistry }) => c.get('llmRegistry');
    const probe = defineModule({
      id: 'probe',
      dependsOn: ['llm'],
      init: (c) => {
        backend = llmRegistryOf(c).default();
        settings = c.get('settings') as unknown as typeof settings;
      },
    });
    const engine = await createEngine({
      paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations },
      host: {
        process: new NodeProcessRunner({ killGraceMs: 100 }),
        clock: { now: () => Date.now() },
        timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
        transport: { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined },
      },
      boot: { devFlags: [], testMode: true },
      modules: [appDbModule, llmModule, probe],
    });
    try {
      settings.set('llm.claude-cli', { path: FAKE, model: 'opus', effort: 'high', inheritUserConfig: true, configDir: '' });
      await backend.run(
        { stepId: 'conformance', runId: 'r', sessionId: '3f2b8c1e-9d4a-4e0b-8a57-1c6d2e9f0a11', system: 's', user: 'u', attachments: [], outputSchema: { title: 'conformance' }, workingDir: dir, timeoutMs: 20_000, maxTurns: 2 },
        { signal: new AbortController().signal, onProgress: () => undefined },
      );
      const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { argv: string[] });
      const argv = calls.find((c) => c.argv.includes('-p'))!.argv;
      expect(argv[argv.indexOf('--model') + 1]).toBe('opus');
      expect(argv[argv.indexOf('--effort') + 1]).toBe('high');
      expect(argv).not.toContain('--safe-mode');
      expect(argv).not.toContain('--strict-mcp-config');
    } finally {
      delete process.env.KINE_FAKE_CLAUDE_LOG;
      delete process.env.KINE_FAKE_CLAUDE_STATE;
      await engine.stop();
    }
  });

  it('the module registry passes verify()', async () => {
    let registry!: import('./registry').LlmRegistry;
    const probe = defineModule({ id: 'probe', dependsOn: ['llm'], init: (c) => void (registry = c.get('llmRegistry')) });
    const engine = await createEngine({
      paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations },
      host: {
        process: new NodeProcessRunner({ killGraceMs: 100 }),
        clock: { now: () => Date.now() },
        timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
        transport: { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined },
      },
      boot: { devFlags: [], testMode: true },
      modules: [appDbModule, llmModule, probe],
    });
    try {
      await expect(registry.verify()).resolves.toBeUndefined();
    } finally {
      await engine.stop();
    }
  });
});
