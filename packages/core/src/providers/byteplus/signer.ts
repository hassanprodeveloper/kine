// BytePlus control-plane request signer: AK/SK HMAC-SHA256 (05 §1 control-plane row; official procedure
// https://docs.byteplus.com/en/docs/byteplus-platform/reference-how-to-calculate-a-signature, S1.md §S1.5).
// Pure and `node:crypto` only. Reference implementation: spikes/byteplus/assets.ts:39-63 (read, never imported).
import { createHash, createHmac } from 'node:crypto';

export interface SignInput {
  method: string;
  path: string;
  query: Record<string, string>;
  /** Must carry `content-type` and `host`; `x-content-sha256` and `x-date` are added here. */
  headers: Record<string, string>;
  body: string;
}
export interface SignOptions {
  ak: string;
  sk: string;
  region: string;
  service: string;
  /** `X-Date`, `YYYYMMDDTHHMMSSZ`. */
  date: string;
}
export interface SignedRequest {
  headers: Record<string, string>;
  canonicalRequest: string;
  stringToSign: string;
}

const sha256hex = (s: string): string => createHash('sha256').update(s).digest('hex');
const hmac = (key: string | Buffer, s: string): Buffer => createHmac('sha256', key).update(s).digest();
/** RFC 3986 percent-encoding (also encodes `! ' ( ) *`). */
const enc = (s: string): string => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Canonical query string: keys sorted, RFC 3986 encoded. The URL sent uses the same encoding so both sides agree. */
export function encodeQuery(query: Record<string, string>): string {
  return Object.keys(query)
    .sort()
    .map((k) => `${enc(k)}=${enc(query[k] ?? '')}`)
    .join('&');
}

export function formatXDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function signRequest(req: SignInput, o: SignOptions): SignedRequest {
  const bodyHash = sha256hex(req.body);
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers)) lower[k.toLowerCase()] = String(v).trim();
  lower['x-content-sha256'] = bodyHash;
  lower['x-date'] = o.date;
  const names = Object.keys(lower).sort();
  const signedHeaders = names.join(';');
  const canonicalHeaders = names.map((n) => `${n}:${lower[n]}\n`).join('');
  const canonicalQuery = encodeQuery(req.query);
  const canonicalRequest = [req.method.toUpperCase(), req.path || '/', canonicalQuery, canonicalHeaders, signedHeaders, bodyHash].join('\n');
  const day = o.date.slice(0, 8);
  const scope = `${day}/${o.region}/${o.service}/request`;
  const stringToSign = ['HMAC-SHA256', o.date, scope, sha256hex(canonicalRequest)].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(o.sk, day), o.region), o.service), 'request');
  const signature = hmac(signingKey, stringToSign).toString('hex');
  return {
    canonicalRequest,
    stringToSign,
    headers: {
      'Content-Type': lower['content-type'] ?? 'application/json',
      Host: lower['host'] ?? '',
      'X-Content-Sha256': bodyHash,
      'X-Date': o.date,
      Authorization: `HMAC-SHA256 Credential=${o.ak}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}
