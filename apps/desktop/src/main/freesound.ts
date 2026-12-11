// Freesound search and preview download, run in main with the user's own key (E5-T05a, A-E5-9, DL-134 (6)).
// The engine passes the vault ciphertext; the plaintext key is decrypted here, sent only in the `Authorization` header to
// host `freesound.org`, and never put in a message, log, result or URL. Only CC0 and CC-BY sounds are returned or downloaded.
import { createWriteStream, rmSync } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { FreesoundResultSchema, type EditorCredit, type ErrorCode, type FreesoundResult } from '@kine/schema';

const API = 'https://freesound.org/apiv2';
const FIELDS = 'id,name,username,license,duration,url,previews';
const FILTER = 'license:("Creative Commons 0" OR "Attribution")';
const PAGE_SIZE = 30;
const KEY_HOST = 'freesound.org';
export const MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024;

/** A failure with a fixed, key-free message; the host RPC server forwards `code` and `message` as they are. */
export class FreesoundError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'FreesoundError';
  }
}

export type FreesoundLicense = 'cc0' | 'cc-by';

/** A-E5-9: names `Creative Commons 0` / `Attribution` and creativecommons.org URL forms; anything else (NonCommercial, Sampling+, unknown) is null. */
export function classifyLicense(value: string): FreesoundLicense | null {
  const v = value.trim();
  if (v === 'Creative Commons 0') return 'cc0';
  if (v === 'Attribution') return 'cc-by';
  if (/^https?:\/\/creativecommons\.org\/publicdomain\/zero\/[\d.]+\/?$/.test(v)) return 'cc0';
  if (/^https?:\/\/creativecommons\.org\/licenses\/by\/[\d.]+\/?$/.test(v)) return 'cc-by';
  return null;
}

/** The licence name shown in a credit: Freesound's own name, or a short name built from the URL form. */
function licenseName(value: string, kind: FreesoundLicense): string {
  const v = value.trim();
  const ver = /\/([\d.]+)\/?$/.exec(v)?.[1];
  if (!v.startsWith('http')) return v;
  return kind === 'cc0' ? `CC0 ${ver ?? '1.0'}` : `CC BY ${ver ?? '4.0'}`;
}

export interface FreesoundDeps {
  fetch: typeof fetch;
  /** Plaintext of a vault ciphertext (rejects when it cannot be read). */
  decrypt(ciphertextB64: string): Promise<string>;
  /** Fixed strings only; never a key, ciphertext or URL query. */
  warn?(message: string): void;
  maxBytes?: number;
}

interface RawSound {
  id: number;
  name: string;
  username: string;
  license: string;
  duration: number;
  url: string;
  previews?: Record<string, string>;
}

export function createFreesound(deps: FreesoundDeps) {
  const maxBytes = deps.maxBytes ?? MAX_DOWNLOAD_BYTES;

  const readKey = async (ciphertextB64: string): Promise<string> => {
    try {
      const key = await deps.decrypt(ciphertextB64);
      if (key.length > 0) return key;
    } catch {
      // fall through: the cause may hold the key
    }
    throw new FreesoundError('auth_invalid', 'Freesound key could not be read');
  };

  const httpError = async (res: Response): Promise<FreesoundError> => {
    if (res.status === 401 || res.status === 403) return new FreesoundError('auth_invalid', 'Freesound did not accept the key');
    if (res.status === 429) {
      let detail: string | undefined;
      try {
        const body = (await res.json()) as { detail?: unknown };
        if (typeof body.detail === 'string' && body.detail.length > 0) detail = body.detail.slice(0, 300);
      } catch {
        // no body
      }
      return new FreesoundError('rate_limited', detail ?? 'Freesound rate limit reached');
    }
    return new FreesoundError('provider_error', `Freesound error ${res.status}`);
  };

  /** One request; the header goes only to host `freesound.org` over https (A-E5-9). */
  const request = async (url: URL, key: string): Promise<Response> => {
    if (url.protocol !== 'https:') throw new FreesoundError('provider_error', 'Freesound sent an address that is not allowed');
    const headers: Record<string, string> = url.hostname === KEY_HOST ? { Authorization: `Token ${key}` } : {};
    let res: Response;
    try {
      res = await deps.fetch(url.href, { headers });
    } catch {
      throw new FreesoundError('network_unreachable', 'Freesound could not be reached');
    }
    if (!res.ok) throw await httpError(res);
    return res;
  };

  const readJson = async (res: Response): Promise<unknown> => {
    try {
      return await res.json();
    } catch {
      throw new FreesoundError('provider_error', `Freesound error ${res.status}`);
    }
  };

  const toResult = (s: RawSound): FreesoundResult | null => {
    if (typeof s?.license !== 'string') return null;
    const kind = classifyLicense(s.license);
    if (kind === null) return null;
    const parsed = FreesoundResultSchema.safeParse({
      soundId: s.id,
      name: s.name,
      author: s.username,
      license: kind,
      licenseName: licenseName(s.license, kind),
      durationMs: Math.round(Number(s.duration) * 1000),
      url: s.url,
    });
    return parsed.success ? parsed.data : null;
  };

  return {
    async search(p: { ciphertextB64: string; query: string; page: number }): Promise<{ count: number; next: boolean; results: FreesoundResult[] }> {
      const key = await readKey(p.ciphertextB64);
      const url = new URL(`${API}/search/`);
      url.searchParams.set('query', p.query);
      url.searchParams.set('filter', FILTER);
      url.searchParams.set('fields', FIELDS);
      url.searchParams.set('page', String(p.page));
      url.searchParams.set('page_size', String(PAGE_SIZE));
      const body = (await readJson(await request(url, key))) as { count?: unknown; next?: unknown; results?: unknown };
      if (typeof body?.count !== 'number' || !Array.isArray(body.results)) throw new FreesoundError('provider_error', 'Freesound error 200');
      const results = (body.results as RawSound[]).flatMap((s) => {
        const r = toResult(s);
        return r === null ? [] : [r];
      });
      const dropped = body.results.length - results.length;
      if (dropped > 0) deps.warn?.(`freesound: dropped ${dropped} result(s) with a licence that is not allowed`);
      return { count: body.count, next: typeof body.next === 'string' && body.next.length > 0, results };
    },

    async download(p: { ciphertextB64: string; soundId: number; destAbs: string }): Promise<{ credit: EditorCredit }> {
      if (!path.isAbsolute(p.destAbs) || p.destAbs.split(/[\\/]+/).includes('..')) throw new FreesoundError('invalid_request', 'path must be absolute');
      const key = await readKey(p.ciphertextB64);
      const inst = new URL(`${API}/sounds/${p.soundId}/`);
      inst.searchParams.set('fields', FIELDS);
      const raw = (await readJson(await request(inst, key))) as RawSound;
      const result = typeof raw?.license === 'string' ? toResult(raw) : null;
      if (result === null) throw new FreesoundError('invalid_request', "This sound's licence is not allowed");
      const previewUrl = raw.previews?.['preview-hq-mp3'];
      let preview: URL;
      try {
        preview = new URL(String(previewUrl));
      } catch {
        throw new FreesoundError('provider_error', 'Freesound did not offer a preview of this sound');
      }
      const res = await request(preview, key);
      const declared = Number(res.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > maxBytes) {
        await res.body?.cancel().catch(() => undefined);
        throw new FreesoundError('provider_error', 'This sound is too large to import');
      }
      if (res.body === null) throw new FreesoundError('provider_error', `Freesound error ${res.status}`);
      let size = 0;
      const cap = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          size += chunk.length;
          if (size > maxBytes) cb(new FreesoundError('provider_error', 'This sound is too large to import'));
          else cb(null, chunk);
        },
      });
      try {
        // `pipeline` honours backpressure: the response is read only as fast as the file is written.
        await pipeline(Readable.fromWeb(res.body as never), cap, createWriteStream(p.destAbs, { flags: 'wx' }));
      } catch (e) {
        rmSync(p.destAbs, { force: true });
        if (e instanceof FreesoundError) throw e;
        throw new FreesoundError('network_unreachable', 'Freesound could not be reached');
      }
      return {
        credit: {
          source: 'freesound',
          soundId: result.soundId,
          name: result.name,
          author: result.author,
          license: result.license,
          licenseName: result.licenseName,
          url: result.url,
        },
      };
    },
  };
}

export type Freesound = ReturnType<typeof createFreesound>;
