import { describe, expect, it } from 'vitest';
import { capSerialized, redact, scrubError } from './redact';

const none = { secrets: new Set<string>() };

describe('redact', () => {
  it('replaces every redaction path at any depth', () => {
    const out = redact(
      {
        authorization: 'a', Authorization: 'b', apiKey: 'c', api_key: 'd', key: 'e', secret: 'f', token: 'g', accessKey: 'h', secretKey: 'i',
        b64_json: 'j', headers: { 'x-any': 'k', other: 'l' },
        deep: [{ nested: { token: 't', image_url: { url: 'http://x/y' }, keep: 'ok' } }],
      },
      none,
    ) as Record<string, unknown>;
    const flat = JSON.stringify(out);
    for (const v of ['"a"', '"b"', '"c"', '"d"', '"e"', '"f"', '"g"', '"h"', '"i"', '"j"', '"k"', '"l"', '"t"', 'http://x/y']) expect(flat).not.toContain(v);
    expect(flat).toContain('"keep":"ok"');
    expect((out.headers as Record<string, string>)['x-any']).toBe('[redacted]');
    expect(flat.match(/\[redacted\]/g)).toHaveLength(14);
  });
  it('replaces a registered secret inside any string with ***last4', () => {
    const out = redact({ msg: 'call failed with sk-abcdef123456 in url' }, { secrets: new Set(['sk-abcdef123456']) });
    expect(out).toEqual({ msg: 'call failed with ***3456 in url' });
  });
  it('cuts base64 and data URIs to 64 chars', () => {
    const b64 = 'QUJD'.repeat(256);
    const uri = `data:image/png;base64,${b64}`;
    const out = redact({ a: b64, b: uri }, none) as { a: string; b: string };
    expect(out.a).toHaveLength(64);
    expect(out.b).toHaveLength(64);
    expect(redact('short text', none)).toBe('short text');
  });
  it('caps a raw response over 8 KB', () => {
    const big = { text: 'word '.repeat(4000) };
    const out = capSerialized(big);
    expect(out.length).toBeLessThanOrEqual(8192 + 20);
    expect(capSerialized({ a: 1 })).toBe('{"a":1}');
  });
  it('scrubError strips URLs', () => {
    expect(scrubError(new Error('GET https://a.b/c?x=1 failed'))).toBe('GET <url> failed');
  });
});
