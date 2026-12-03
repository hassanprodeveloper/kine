// Log redaction (spec 12 §5): path redaction, decrypted-secret scrubber, base64 truncation, 8 KB raw-response cap.
const REDACTED = '[redacted]';
const KEYS = new Set(['authorization', 'apikey', 'api_key', 'key', 'secret', 'token', 'accesskey', 'secretkey', 'b64_json']);
export const MAX_PAYLOAD_CHARS = 64;
export const MAX_RAW_BYTES = 8 * 1024;
const MIN_SECRET_LENGTH = 8;

export interface RedactOptions {
  secrets: ReadonlySet<string>;
}

/** Strips URLs: diagnostics never carry result or API URLs (07 §9). */
export const scrubError = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/https?:\/\/\S+/gi, '<url>').slice(0, 300);

const BASE64 = /^[A-Za-z0-9+/_-]{64,}={0,2}$/;

function scrubString(s: string, secrets: ReadonlySet<string>): string {
  let out = s;
  for (const secret of secrets) if (secret.length >= MIN_SECRET_LENGTH && out.includes(secret)) out = out.split(secret).join(`***${secret.slice(-4)}`);
  if (out.length > MAX_PAYLOAD_CHARS && (out.startsWith('data:') || BASE64.test(out))) return out.slice(0, MAX_PAYLOAD_CHARS);
  return out;
}

function walk(v: unknown, o: RedactOptions, parent: string | undefined, grand: string | undefined, seen: WeakSet<object>): unknown {
  if (typeof v === 'string') return scrubString(v, o.secrets);
  if (v === null || typeof v !== 'object') return v;
  if (seen.has(v)) return '[circular]';
  seen.add(v);
  if (Array.isArray(v)) return v.map((x) => walk(x, o, parent, grand, seen));
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    const lower = k.toLowerCase();
    const hit = KEYS.has(lower) || parent?.toLowerCase() === 'headers' || (lower === 'url' && parent === 'image_url');
    out[k] = hit ? REDACTED : walk(x, o, k, parent, seen);
  }
  return out;
}

/** Returns a redacted deep copy of `value`. */
export function redact(value: unknown, o: RedactOptions): unknown {
  return walk(value, o, undefined, undefined, new WeakSet());
}

/** Serializes `value` and caps it at 8 KB (provider raw responses). */
export function capSerialized(value: unknown): string {
  const s = typeof value === 'string' ? value : (JSON.stringify(value) ?? '');
  return s.length > MAX_RAW_BYTES ? `${s.slice(0, MAX_RAW_BYTES)}…[truncated]` : s;
}
