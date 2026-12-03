// Engine diagnostics port (spec 12 §5): redacted logging to an injected sink + per-module error counters.
import { defineModule } from '../modules';
import { capSerialized, redact } from './redact';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LogSink = (level: LogLevel, line: string) => void;

export interface Diagnostics {
  log(level: LogLevel, obj: Record<string, unknown>, msg?: string): void;
  count(module: string, code: string): void;
  counters(): Record<string, number>;
  registerSecret(value: string): void;
}

declare module '../modules' {
  interface EngineServices {
    diagnostics: Diagnostics;
  }
}

const RANK: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };
/** Engine default: stderr at `warn` and above. No file sink yet (PLAN Open items). */
export const stderrSink: LogSink = (level, line) => {
  if (RANK[level] >= RANK.warn) process.stderr.write(`${line}\n`);
};
const noopSink: LogSink = () => {};
const PROMPT_KEYS = new Set(['prompt', 'prompts']);

export function createDiagnostics(sink: LogSink = noopSink): Diagnostics {
  const secrets = new Set<string>();
  const counts = new Map<string, number>();
  return {
    log(level, obj, msg) {
      const kept: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) if (level === 'debug' || !PROMPT_KEYS.has(k)) kept[k] = v;
      const clean = redact({ ...kept, ...(msg !== undefined ? { msg } : {}) }, { secrets });
      sink(level, capSerialized(clean));
    },
    count(module, code) {
      const k = `${module}.${code}`;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    },
    counters: () => Object.fromEntries(counts),
    registerSecret(value) {
      if (value.length > 0) secrets.add(value);
    },
  };
}

export const diagnosticsModule = defineModule({
  id: 'diagnostics',
  init(ctx) {
    ctx.provide('diagnostics', createDiagnostics(ctx.boot.testMode ? undefined : stderrSink));
  },
});

export default diagnosticsModule;
