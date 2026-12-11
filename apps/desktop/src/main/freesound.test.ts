// E5-T05a (A-E5-9): Freesound search and preview download in main. `fetch` and `decrypt` are injected; no network.
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyLicense, createFreesound, FreesoundError, MAX_DOWNLOAD_BYTES } from './freesound';

const KEY = 'sup3r-secret-key-1234567890';
const CIPHER = 'Y2lwaGVydGV4dC1vZi10aGUta2V5';
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'kine-fs-'));
  dirs.push(d);
  return d;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const sound = (id: number, license: string, over: Record<string, unknown> = {}) => ({
  id,
  name: `Sound ${id}`,
  username: `user${id}`,
  license,
  duration: 1.5,
  url: `https://freesound.org/people/user${id}/sounds/${id}/`,
  previews: { 'preview-hq-mp3': `https://cdn.freesound.org/previews/${id}.mp3` },
  ...over,
});

type Call = { url: URL; headers: Record<string, string> };
function rig(handler: (c: Call) => Response | Promise<Response>, opts: { decrypt?: (c: string) => Promise<string> } = {}) {
  const calls: Call[] = [];
  const warns: string[] = [];
  const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const c = { url: new URL(String(input)), headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>)) };
    calls.push(c);
    return handler(c);
  });
  const decrypt = vi.fn(opts.decrypt ?? (async () => KEY));
  const fs = createFreesound({ fetch: fetchFn as unknown as typeof fetch, decrypt, warn: (m) => void warns.push(m) });
  return { fs, calls, warns, fetchFn, decrypt };
}

const secretFree = (strings: string[]) => strings.forEach((s) => (expect(s).not.toContain(KEY), expect(s).not.toContain(CIPHER)));

describe('classifyLicense', () => {
  it('maps names and creativecommons.org URLs', () => {
    expect(classifyLicense('Creative Commons 0')).toBe('cc0');
    expect(classifyLicense('http://creativecommons.org/publicdomain/zero/1.0/')).toBe('cc0');
    expect(classifyLicense('https://creativecommons.org/publicdomain/zero/1.0/')).toBe('cc0');
    expect(classifyLicense('Attribution')).toBe('cc-by');
    expect(classifyLicense('https://creativecommons.org/licenses/by/4.0/')).toBe('cc-by');
    expect(classifyLicense('http://creativecommons.org/licenses/by/3.0/')).toBe('cc-by');
  });
  it('drops everything else', () => {
    for (const v of ['Attribution NonCommercial', 'https://creativecommons.org/licenses/by-nc/4.0/', 'https://creativecommons.org/licenses/by-sa/4.0/', 'Sampling+', 'https://creativecommons.org/licenses/sampling+/1.0/', 'Public domain', '', 'https://evil.example/creativecommons.org/licenses/by/4.0/'])
      expect(classifyLicense(v), v).toBeNull();
  });
});

describe('search', () => {
  it('sends the filter, fields, page size and the Token header', async () => {
    const r = rig(() => json({ count: 1, next: null, results: [sound(7, 'Creative Commons 0')] }));
    const out = await r.fs.search({ ciphertextB64: CIPHER, query: 'rain storm', page: 2 });
    expect(r.decrypt).toHaveBeenCalledWith(CIPHER);
    expect(r.calls).toHaveLength(1);
    const { url, headers } = r.calls[0]!;
    expect(url.origin + url.pathname).toBe('https://freesound.org/apiv2/search/');
    expect(url.searchParams.get('query')).toBe('rain storm');
    expect(url.searchParams.get('filter')).toBe('license:("Creative Commons 0" OR "Attribution")');
    expect(url.searchParams.get('fields')).toBe('id,name,username,license,duration,url,previews');
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('page_size')).toBe('30');
    expect(headers.Authorization).toBe(`Token ${KEY}`);
    expect(url.search).not.toContain(KEY);
    expect(out).toEqual({
      count: 1,
      next: false,
      results: [{ soundId: 7, name: 'Sound 7', author: 'user7', license: 'cc0', licenseName: 'Creative Commons 0', durationMs: 1500, url: 'https://freesound.org/people/user7/sounds/7/' }],
    });
  });

  it('drops NonCommercial, by-nc URL, Sampling+ and unknown licences; keeps URL forms; next is a boolean', async () => {
    const r = rig(() =>
      json({
        count: 6,
        next: 'https://freesound.org/apiv2/search/?page=2',
        results: [
          sound(1, 'Attribution NonCommercial'),
          sound(2, 'https://creativecommons.org/licenses/by-nc/4.0/'),
          sound(3, 'Sampling+'),
          sound(4, 'who knows'),
          sound(5, 'https://creativecommons.org/licenses/by/4.0/'),
          sound(6, 'Attribution'),
        ],
      }),
    );
    const out = await r.fs.search({ ciphertextB64: CIPHER, query: 'x', page: 1 });
    expect(out.results.map((x) => [x.soundId, x.license])).toEqual([[5, 'cc-by'], [6, 'cc-by']]);
    expect(out.results[0]!.licenseName).toBe('CC BY 4.0');
    expect(out.next).toBe(true);
    expect(out.count).toBe(6);
  });

  it('makes no request when the key does not decrypt', async () => {
    const r = rig(() => json({}), { decrypt: async () => { throw new Error(`boom ${KEY}`); } });
    const e = await r.fs.search({ ciphertextB64: CIPHER, query: 'x', page: 1 }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(FreesoundError);
    expect((e as FreesoundError).code).toBe('auth_invalid');
    expect(r.fetchFn).not.toHaveBeenCalled();
    secretFree([(e as Error).message]);
  });

  it.each([
    [401, {}, 'auth_invalid', 'Freesound did not accept the key'],
    [403, {}, 'auth_invalid', 'Freesound did not accept the key'],
    [429, { detail: 'Request was throttled. Expected available in 30 seconds.' }, 'rate_limited', 'Request was throttled. Expected available in 30 seconds.'],
    [500, {}, 'provider_error', 'Freesound error 500'],
    [404, {}, 'provider_error', 'Freesound error 404'],
  ])('maps HTTP %s', async (status, body, code, message) => {
    const r = rig(() => json(body, status));
    const e = (await r.fs.search({ ciphertextB64: CIPHER, query: 'x', page: 1 }).catch((x: unknown) => x)) as FreesoundError;
    expect(e).toBeInstanceOf(FreesoundError);
    expect([e.code, e.message]).toEqual([code, message]);
  });

  it('maps a network error to network_unreachable without echoing it', async () => {
    const r = rig(() => { throw new TypeError(`fetch failed for Token ${KEY}`); });
    const e = (await r.fs.search({ ciphertextB64: CIPHER, query: 'x', page: 1 }).catch((x: unknown) => x)) as FreesoundError;
    expect(e.code).toBe('network_unreachable');
    secretFree([e.message, ...r.warns]);
  });

  it('a malformed 200 body is a provider_error', async () => {
    const r = rig(() => json({ nope: true }));
    const e = (await r.fs.search({ ciphertextB64: CIPHER, query: 'x', page: 1 }).catch((x: unknown) => x)) as FreesoundError;
    expect([e.code, e.message]).toEqual(['provider_error', 'Freesound error 200']);
  });

  it('no captured string holds the key or the ciphertext', async () => {
    const r = rig(() => json({ count: 1, next: null, results: [sound(1, 'Attribution NonCommercial')] }));
    const out = await r.fs.search({ ciphertextB64: CIPHER, query: 'x', page: 1 });
    secretFree([JSON.stringify(out), ...r.warns]);
  });
});

describe('download', () => {
  const mp3 = Buffer.from('ID3 pretend mp3 bytes '.repeat(500));
  const mkHandler = (instance: Record<string, unknown>, bytes: Buffer | Response = mp3) => (c: Call) =>
    c.url.pathname.startsWith('/apiv2/sounds/') ? json(instance) : bytes instanceof Response ? bytes : new Response(new Uint8Array(bytes), { status: 200 });

  it('re-fetches the instance, streams preview-hq-mp3 to destAbs and returns the credit', async () => {
    const r = rig(mkHandler(sound(7, 'Creative Commons 0')));
    const dest = join(tmp(), 'f.part');
    const out = await r.fs.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: dest });
    expect(readFileSync(dest)).toEqual(mp3);
    expect(out.credit).toEqual({ source: 'freesound', soundId: 7, name: 'Sound 7', author: 'user7', license: 'cc0', licenseName: 'Creative Commons 0', url: 'https://freesound.org/people/user7/sounds/7/' });
    const inst = r.calls[0]!;
    expect(inst.url.origin + inst.url.pathname).toBe('https://freesound.org/apiv2/sounds/7/');
    expect(inst.url.searchParams.get('fields')).toBe('id,name,username,license,duration,url,previews');
    expect(inst.headers.Authorization).toBe(`Token ${KEY}`);
  });

  it('refuses a sound whose licence is not allowed, before any preview request, and writes no file', async () => {
    const r = rig(mkHandler(sound(7, 'Attribution NonCommercial')));
    const dest = join(tmp(), 'f.part');
    const e = (await r.fs.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: dest }).catch((x: unknown) => x)) as FreesoundError;
    expect([e.code, e.message]).toEqual(['invalid_request', "This sound's licence is not allowed"]);
    expect(r.calls).toHaveLength(1);
    expect(existsSync(dest)).toBe(false);
  });

  it('sends the header to freesound.org previews only, never to another host', async () => {
    const a = rig(mkHandler(sound(7, 'Attribution', { previews: { 'preview-hq-mp3': 'https://freesound.org/data/previews/7.mp3' } })));
    await a.fs.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: join(tmp(), 'a.part') });
    expect(a.calls[1]!.headers.Authorization).toBe(`Token ${KEY}`);
    for (const host of ['https://cdn.freesound.org/p.mp3', 'https://freesound.org.evil.example/p.mp3']) {
      const b = rig(mkHandler(sound(7, 'Attribution', { previews: { 'preview-hq-mp3': host } })));
      await b.fs.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: join(tmp(), 'b.part') });
      expect(b.calls[1]!.url.href).toBe(host);
      expect(b.calls[1]!.headers.Authorization).toBeUndefined();
      expect(JSON.stringify(b.calls[1]!.headers)).not.toContain(KEY);
    }
  });

  it('refuses a non-https preview URL', async () => {
    const r = rig(mkHandler(sound(7, 'Attribution', { previews: { 'preview-hq-mp3': 'http://freesound.org/p.mp3' } })));
    const e = (await r.fs.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: join(tmp(), 'f.part') }).catch((x: unknown) => x)) as FreesoundError;
    expect(e.code).toBe('provider_error');
    expect(r.calls).toHaveLength(1);
  });

  it('refuses a missing preview', async () => {
    const r = rig(mkHandler(sound(7, 'Attribution', { previews: {} })));
    const e = (await r.fs.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: join(tmp(), 'f.part') }).catch((x: unknown) => x)) as FreesoundError;
    expect(e.code).toBe('provider_error');
  });

  it('caps the size: a declared length over the cap and a stream that grows past it both fail and leave no file', async () => {
    const over = new Response(new Uint8Array(10), { status: 200, headers: { 'content-length': String(MAX_DOWNLOAD_BYTES + 1) } });
    const a = rig(mkHandler(sound(7, 'Attribution'), over));
    const destA = join(tmp(), 'a.part');
    const ea = (await a.fs.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: destA }).catch((x: unknown) => x)) as FreesoundError;
    expect(ea.code).toBe('provider_error');
    expect(existsSync(destA)).toBe(false);

    const small = createFreesound({
      fetch: (async (u: string | URL) => (String(u).includes('/apiv2/sounds/') ? json(sound(7, 'Attribution')) : new Response(new Uint8Array(100)))) as unknown as typeof fetch,
      decrypt: async () => KEY,
      maxBytes: 50,
    });
    const destB = join(tmp(), 'b.part');
    const eb = (await small.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: destB }).catch((x: unknown) => x)) as FreesoundError;
    expect(eb.code).toBe('provider_error');
    expect(existsSync(destB)).toBe(false);
  });

  it('rejects a relative destAbs and maps a preview 500', async () => {
    const r = rig(mkHandler(sound(7, 'Attribution'), new Response('x', { status: 500 })));
    const rel = (await r.fs.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: 'rel/f.part' }).catch((x: unknown) => x)) as FreesoundError;
    expect(rel.code).toBe('invalid_request');
    expect(r.fetchFn).not.toHaveBeenCalled();
    const e = (await r.fs.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: join(tmp(), 'f.part') }).catch((x: unknown) => x)) as FreesoundError;
    expect([e.code, e.message]).toEqual(['provider_error', 'Freesound error 500']);
  });

  it('no thrown message, warn or result holds the key or the ciphertext', async () => {
    const strings: string[] = [];
    for (const handler of [mkHandler(sound(7, 'Attribution NonCommercial')), mkHandler(sound(7, 'Attribution'), new Response('x', { status: 429, headers: { 'content-type': 'application/json' } }))]) {
      const r = rig(handler);
      const e = await r.fs.download({ ciphertextB64: CIPHER, soundId: 7, destAbs: join(tmp(), 'f.part') }).catch((x: unknown) => x);
      strings.push(String((e as Error).message), ...r.warns);
    }
    secretFree(strings);
  });
});
