// stream-json reading (08 §5): line-oriented NDJSON, result found by `type`, content-free progress phases.
import * as z from 'zod';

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
