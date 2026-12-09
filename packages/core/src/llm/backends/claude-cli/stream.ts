// stream-json reading (08 §5): line-oriented NDJSON, result found by `type`, content-free progress phases.
import * as z from 'zod';
import type { LlmUsageLimits } from '@kine/schema';

/** Any stream event: unknown types pass through unvalidated (08 §5 "other event shapes: one recorded sample"). */
const EvSchema = z.record(z.string(), z.unknown());
export type Ev = z.infer<typeof EvSchema>;

/** The `result` event fields Kine reads (08 §5 table); everything else is allowed and ignored. */
export const ResultEventSchema = z.looseObject({
  type: z.literal('result'),
  subtype: z.string().optional(),
  is_error: z.boolean().optional(),
  result: z.string().optional(),
  errors: z.array(z.string()).optional(),
  structured_output: z.unknown().optional(),
  session_id: z.string().optional(),
  total_cost_usd: z.number().optional(),
  usage: z.record(z.string(), z.unknown()).optional(),
});
export type ResultEvent = z.infer<typeof ResultEventSchema>;

/** `system/init`: model, CLI version and key source (08 §5). */
export const InitEventSchema = z.looseObject({
  type: z.literal('system'),
  subtype: z.literal('init'),
  model: z.string().optional(),
  claude_code_version: z.string().optional(),
  apiKeySource: z.string().optional(),
});

const BlockSchema = z.looseObject({ type: z.string().optional(), name: z.string().optional() });
const AssistantSchema = z.looseObject({ message: z.looseObject({ content: z.array(BlockSchema).optional() }).optional() });

/** Partial lines are buffered; non-JSON lines go to `stderr` (08 §5). */
export class NdjsonSplitter {
  readonly events: Ev[] = [];
  readonly stderr: string[] = [];
  private buf = '';

  /** Feeds a chunk; returns the events completed by it. */
  push(chunk: string): Ev[] {
    this.buf += chunk;
    const out: Ev[] = [];
    let i: number;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      this.line(this.buf.slice(0, i), out);
      this.buf = this.buf.slice(i + 1);
    }
    return out;
  }

  /** Flushes an unterminated last line. */
  end(): Ev[] {
    const out: Ev[] = [];
    if (this.buf) this.line(this.buf, out);
    this.buf = '';
    return out;
  }

  private line(raw: string, out: Ev[]): void {
    const t = raw.trim();
    if (!t) return;
    try {
      const o = EvSchema.safeParse(JSON.parse(t));
      if (o.success) {
        this.events.push(o.data);
        out.push(o.data);
        return;
      }
    } catch {
      // not JSON: log noise
    }
    this.stderr.push(t);
  }
}

export class MalformedEvent extends Error {
  constructor(what: string, detail: string) {
    super(`claude sent a malformed ${what} event: ${detail}`);
    this.name = 'MalformedEvent';
  }
}

/** The `result` event, by type and never by position or subtype (P10-g); the last one wins. Throws if it does not parse. */
export function findResult(events: readonly Ev[]): ResultEvent | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i]?.type !== 'result') continue;
    const r = ResultEventSchema.safeParse(events[i]);
    if (!r.success) throw new MalformedEvent('result', z.prettifyError(r.error));
    return r.data;
  }
  return undefined;
}

/** P10-g (3): `result` on the success arm, `errors[]` joined on `error_*` subtypes. */
export function resultText(result: ResultEvent | undefined): string {
  if (!result) return '';
  if (result.result !== undefined) return result.result;
  return result.errors?.join('\n') ?? '';
}

export interface InitInfo {
  model?: string;
  version?: string;
  apiKeySource?: string;
}

/** Throws if an init event is present but does not parse. */
export function initInfo(events: readonly Ev[]): InitInfo {
  const raw = events.find((e) => e.type === 'system' && e.subtype === 'init');
  const out: InitInfo = {};
  if (raw === undefined) return out;
  const init = InitEventSchema.safeParse(raw);
  if (!init.success) throw new MalformedEvent('init', z.prettifyError(init.error));
  if (init.data.model !== undefined) out.model = init.data.model;
  if (init.data.claude_code_version !== undefined) out.version = init.data.claude_code_version;
  if (init.data.apiKeySource !== undefined) out.apiKeySource = init.data.apiKeySource;
  return out;
}

const READ_TOOL_NAMES = new Set(['Read', 'Glob', 'Grep']);

/** Volatile `llm.progress` phase for an event. Never content (08 §5): a fixed vocabulary only. */
export function phaseOf(ev: Ev): 'starting' | 'thinking' | 'reading' | 'answering' | undefined {
  if (ev.type === 'system' && ev.subtype === 'init') return 'starting';
  if (ev.type !== 'assistant') return undefined;
  const content = AssistantSchema.safeParse(ev).data?.message?.content;
  if (content === undefined) return 'thinking';
  let phase: 'thinking' | 'reading' | 'answering' = 'thinking';
  for (const block of content) {
    if (block.type !== 'tool_use') continue;
    if (block.name === 'StructuredOutput') return 'answering';
    if (typeof block.name === 'string' && READ_TOOL_NAMES.has(block.name)) phase = 'reading';
  }
  return phase;
}

const WINDOW_IDS = { five_hour: 'session', seven_day: 'weekly' } as const;
const STATUSES = { allowed: 'allowed', allowed_warning: 'warning', rejected: 'rejected' } as const;
type Window = LlmUsageLimits['windows'][number];

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const rec = (v: unknown): Record<string, unknown> | undefined => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

function windowOf(id: Window['id'], o: Record<string, unknown>, fallbackStatus: unknown): Window | undefined {
  const u = num(o.utilization);
  if (u === undefined) return undefined;
  const raw = o.status ?? fallbackStatus ?? 'allowed';
  const status = typeof raw === 'string' && raw in STATUSES ? STATUSES[raw as keyof typeof STATUSES] : undefined;
  if (status === undefined) return undefined;
  const reset = num(o.resetsAt);
  // utilization 0-1 -> percent; two decimals hide float noise (0.23 * 100)
  return { id, usedPercent: Math.min(100, Math.max(0, Math.round(u * 10_000) / 100)), resetsAt: reset === undefined ? null : reset * 1000, status };
}

/**
 * DL-81: a `rate_limit_event` line -> vendor-neutral usage windows. `unifiedWindows.{five_hour,seven_day}` first, else the
 * top-level `utilization`/`resetsAt` with `rateLimitType`. Every field optional; an unknown shape gives null, never an error.
 */
export function parseUsageLimits(ev: Ev, backend: string, observedAt: number): LlmUsageLimits | null {
  if (ev.type !== 'rate_limit_event') return null;
  const info = rec(ev.rate_limit_info);
  if (info === undefined) return null;
  const windows: Window[] = [];
  const unified = rec(info.unifiedWindows);
  if (unified !== undefined) {
    for (const [key, id] of Object.entries(WINDOW_IDS)) {
      const o = rec(unified[key]);
      const w = o === undefined ? undefined : windowOf(id, o, undefined);
      if (w !== undefined) windows.push(w);
    }
  }
  if (windows.length === 0 && typeof info.rateLimitType === 'string' && info.rateLimitType in WINDOW_IDS) {
    const w = windowOf(WINDOW_IDS[info.rateLimitType as keyof typeof WINDOW_IDS], info, undefined);
    if (w !== undefined) windows.push(w);
  }
  return windows.length === 0 ? null : { backend, observedAt, windows };
}

const count = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);

/** Vendor-neutral token counts and cache lifetime from the `result` usage (RF/ A2, A3; 08 §5). */
export function usageOf(result: ResultEvent): { tokens?: { input: number; output: number; cacheRead: number; cacheWrite: number }; cacheLifetimeMs?: number } {
  const u = result.usage;
  if (u === undefined) return {};
  const out: ReturnType<typeof usageOf> = {};
  const input = count(u.input_tokens);
  const output = count(u.output_tokens);
  const cacheRead = count(u.cache_read_input_tokens);
  const cacheWrite = count(u.cache_creation_input_tokens);
  if (input !== undefined && output !== undefined && cacheRead !== undefined && cacheWrite !== undefined) out.tokens = { input, output, cacheRead, cacheWrite };
  const cc = u.cache_creation;
  if (typeof cc === 'object' && cc !== null) {
    const c = cc as Record<string, unknown>;
    if ((count(c.ephemeral_1h_input_tokens) ?? 0) > 0) out.cacheLifetimeMs = 3_600_000;
    else if ((count(c.ephemeral_5m_input_tokens) ?? 0) > 0) out.cacheLifetimeMs = 300_000;
  }
  return out;
}
