import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { formatXDate, signRequest } from './signer';

// Self-consistency vector only: no official test vector exists (S1.md §S1.5 "Signing (official)").
// The credentials are placeholders. The expected values below are recomputed step by step in the test.
const CREDS = { ak: 'AK-placeholder-0001', sk: 'SK-placeholder-0002', region: 'ap-southeast-1', service: 'ark', date: '20261128T101530Z' };
const BODY = '{"Filter":{"GroupType":"AIGC"},"ProjectName":"default"}';
const REQ = {
  method: 'POST',
  path: '/',
  query: { Version: '2024-01-01', Action: 'ListAssetGroups' },
  headers: { 'Content-Type': 'application/json', Host: 'ark.ap-southeast-1.byteplusapi.com' },
  body: BODY,
};

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const mac = (k: string | Buffer, s: string) => createHmac('sha256', k).update(s).digest();

describe('signRequest', () => {
  const out = signRequest(REQ, CREDS);
  const bodyHash = sha(BODY);

  it('builds the canonical request from sorted query and the four signed headers', () => {
    expect(out.canonicalRequest).toBe(
      [
        'POST',
        '/',
        'Action=ListAssetGroups&Version=2024-01-01',
        'content-type:application/json\nhost:ark.ap-southeast-1.byteplusapi.com\nx-content-sha256:' + bodyHash + '\nx-date:20261128T101530Z\n',
        'content-type;host;x-content-sha256;x-date',
        bodyHash,
      ].join('\n'),
    );
  });

  it('builds the string to sign with the day/region/service/request scope', () => {
    expect(out.stringToSign).toBe(
      ['HMAC-SHA256', '20261128T101530Z', '20261128/ap-southeast-1/ark/request', sha(out.canonicalRequest)].join('\n'),
    );
  });

  it('signs with the date -> region -> service -> request key chain', () => {
    const key = mac(mac(mac(mac(CREDS.sk, '20261128'), 'ap-southeast-1'), 'ark'), 'request');
    const signature = mac(key, out.stringToSign).toString('hex');
    expect(out.headers['Authorization']).toBe(
      `HMAC-SHA256 Credential=${CREDS.ak}/20261128/ap-southeast-1/ark/request, SignedHeaders=content-type;host;x-content-sha256;x-date, Signature=${signature}`,
    );
  });

  it('returns the headers to send', () => {
    expect(out.headers).toMatchObject({
      'Content-Type': 'application/json',
      Host: 'ark.ap-southeast-1.byteplusapi.com',
      'X-Content-Sha256': bodyHash,
      'X-Date': '20261128T101530Z',
    });
  });

  it('golden signature (frozen; cross-checked against the S1 spike signer)', () => {
    expect(out.headers['Authorization']).toMatch(/Signature=[0-9a-f]{64}$/);
    expect(out.headers['Authorization']).toContain('Signature=3c18a37abe274aa816c8c6551d2c8f8dee667bcedabcffe63d4a8fd4bfd8f7f0');
  });

  it('percent-encodes query values and is order independent', () => {
    const a = signRequest({ ...REQ, query: { A: 'x y', B: "!'()*" } }, CREDS);
    const b = signRequest({ ...REQ, query: { B: "!'()*", A: 'x y' } }, CREDS);
    expect(a.canonicalRequest).toContain('\nA=x%20y&B=%21%27%28%29%2A\n');
    expect(b.headers['Authorization']).toBe(a.headers['Authorization']);
  });

  it('a different body, secret or date changes the signature', () => {
    const sig = (r: typeof REQ, c = CREDS) => signRequest(r, c).headers['Authorization'];
    expect(sig({ ...REQ, body: '{}' })).not.toBe(sig(REQ));
    expect(sig(REQ, { ...CREDS, sk: 'SK-placeholder-other' })).not.toBe(sig(REQ));
    expect(sig(REQ, { ...CREDS, date: '20261129T101530Z' })).not.toBe(sig(REQ));
  });
});

describe('formatXDate', () => {
  it('formats YYYYMMDDTHHMMSSZ in UTC', () => {
    expect(formatXDate(new Date('2026-11-28T10:15:30.123Z'))).toBe('20261128T101530Z');
  });
});
