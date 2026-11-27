// S1.5 unit tests. The signing vector is UNVERIFIED (self-consistency): fake AK/SK, fixed date and body, every
// intermediate recomputed here step by step with node:crypto from the procedure on the official signature page
// (https://docs.byteplus.com/en/docs/byteplus-platform/reference-how-to-calculate-a-signature). No official vector exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import {
  ASSET_HOST, ASSET_VERSION, buildAssetRequest, buildSeedanceAssetUse, buildTrustedOutputBody, classifyAssetStatus, classifyTrustedOutput, findErrorFields, redactedHeaders, reusableGroupId, sign,
} from './assets.ts';
import { classifyRefsProbe, redact, refsEvidence, refsSource } from './lib.ts';

const AK = 'AKTESTFAKE0000000000';
const SK = 'SKTESTFAKE+0000000000000000000000000000';
const DATE = '20261127T010203Z';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const hmac = (k: string | Buffer, s: string) => createHmac('sha256', k).update(s).digest();

test('sign: signature chain matches an independent step-by-step computation (UNVERIFIED vector)', () => {
  const body = '{"Filter":{"GroupType":"AIGC"},"ProjectName":"default"}';
  const out = sign(
    { method: 'POST', path: '/', query: { Version: '2024-01-01', Action: 'ListAssetGroups' }, headers: { 'Content-Type': 'application/json', Host: ASSET_HOST }, body },
    { ak: AK, sk: SK, date: DATE, region: 'ap-southeast-1', service: 'ark' },
  );
  const bodyHash = sha(body);
  const canonical = [
    'POST', '/', 'Action=ListAssetGroups&Version=2024-01-01',
    `content-type:application/json\nhost:${ASSET_HOST}\nx-content-sha256:${bodyHash}\nx-date:${DATE}\n`,
    'content-type;host;x-content-sha256;x-date', bodyHash,
  ].join('\n');
  assert.equal(out.canonicalRequest, canonical);
  const scope = '20261127/ap-southeast-1/ark/request';
  assert.equal(out.credentialScope, scope);
  const sts = ['HMAC-SHA256', DATE, scope, sha(canonical)].join('\n');
  assert.equal(out.stringToSign, sts);
  const kDate = hmac(SK, '20261127');
  const kRegion = hmac(kDate, 'ap-southeast-1');
  const kService = hmac(kRegion, 'ark');
  const kSigning = hmac(kService, 'request');
  const signature = hmac(kSigning, sts).toString('hex');
  assert.equal(out.signature, signature);
  assert.equal(out.headers.Authorization,
    `HMAC-SHA256 Credential=${AK}/${scope}, SignedHeaders=content-type;host;x-content-sha256;x-date, Signature=${signature}`);
  assert.equal(out.headers['X-Date'], DATE);
  assert.equal(out.headers['X-Content-Sha256'], bodyHash);
  assert.equal(out.signedHeaders, 'content-type;host;x-content-sha256;x-date');
});

test('sign: signature depends on secret, body and date', () => {
  const base = { method: 'POST', path: '/', query: { Action: 'GetAsset', Version: ASSET_VERSION }, headers: { 'content-type': 'application/json', host: ASSET_HOST }, body: '{}' };
  const o = { ak: AK, sk: SK, date: DATE, region: 'ap-southeast-1', service: 'ark' };
  const a = sign(base, o).signature;
  assert.notEqual(a, sign(base, { ...o, sk: SK + 'x' }).signature);
  assert.notEqual(a, sign({ ...base, body: '{"a":1}' }, o).signature);
  assert.notEqual(a, sign(base, { ...o, date: '20261127T010204Z' }).signature);
  assert.equal(a, sign(base, o).signature);
});

test('sign: query values are URL-encoded and sorted, header values trimmed', () => {
  const out = sign(
    { method: 'POST', path: '/', query: { b: 'a b', a: "x'y" }, headers: { 'Content-Type': '  application/json ', Host: ASSET_HOST }, body: '' },
    { ak: AK, sk: SK, date: DATE, region: 'ap-southeast-1', service: 'ark' },
  );
  const lines = out.canonicalRequest.split('\n');
  assert.equal(lines[2], 'a=x%27y&b=a%20b');
  assert.equal(lines[3], 'content-type:application/json');
});

test('buildAssetRequest: documented-by-ark-mcp shapes (UNVERIFIED)', () => {
  const g = buildAssetRequest('CreateAssetGroup', { Name: 'kine-spike' });
  assert.equal(g.method, 'POST');
  assert.equal(g.path, '/');
  assert.deepEqual(g.query, { Action: 'CreateAssetGroup', Version: '2024-01-01' });
  assert.deepEqual(JSON.parse(g.body), { Name: 'kine-spike', GroupType: 'AIGC', ProjectName: 'default' });
  const a = buildAssetRequest('CreateAsset', { GroupId: 'g1', URL: 'https://example.invalid/x.png', Name: 'sheet' });
  assert.deepEqual(JSON.parse(a.body), { GroupId: 'g1', URL: 'https://example.invalid/x.png', AssetType: 'Image', Name: 'sheet', ProjectName: 'default' });
  assert.deepEqual(JSON.parse(buildAssetRequest('GetAsset', { Id: 'a1' }).body), { Id: 'a1', ProjectName: 'default' });
  assert.deepEqual(JSON.parse(buildAssetRequest('ListAssetGroups', {}).body), { Filter: { GroupType: 'AIGC' }, ProjectName: 'default' });
});

test('buildAssetRequest: ProjectName override', () => {
  assert.equal(JSON.parse(buildAssetRequest('GetAsset', { Id: 'a1' }, 'other').body).ProjectName, 'other');
});

test('classifyAssetStatus', () => {
  assert.equal(classifyAssetStatus('Active'), 'active');
  assert.equal(classifyAssetStatus('Failed'), 'failed');
  assert.equal(classifyAssetStatus('Processing'), 'pending');
  assert.equal(classifyAssetStatus(undefined), 'pending');
});

test('findErrorFields: finds code/message under any Error object, none otherwise', () => {
  assert.deepEqual(findErrorFields({ ResponseMetadata: { Error: { Code: 'X.Y', Message: 'nope' } } }), { code: 'X.Y', message: 'nope' });
  assert.deepEqual(findErrorFields({ error: { code: 'c', message: 'm' } }), { code: 'c', message: 'm' });
  assert.equal(findErrorFields({ Result: { Id: '1' } }), null);
  assert.equal(findErrorFields('text'), null);
});

test('buildSeedanceAssetUse: asset:// reference_image ref (Q-S-4), 480p 4 s', () => {
  const b = buildSeedanceAssetUse('asset-123');
  assert.deepEqual(b.content[1], { type: 'image_url', image_url: { url: 'asset://asset-123' }, role: 'reference_image' });
  assert.equal(b.resolution, '480p');
  assert.equal(b.duration, 4);
  assert.match(String((b.content[0] as { text: string }).text), /Image 1/);
});

test('redactedHeaders hides Authorization and signature values', () => {
  const out = redactedHeaders({ Authorization: 'HMAC-SHA256 Credential=x, Signature=abc', 'X-Date': DATE, 'X-Content-Sha256': 'h', 'X-Signature': 's' });
  assert.equal(out.Authorization, '<REDACTED>');
  assert.equal(out['X-Signature'], '<REDACTED>');
  assert.equal(out['X-Date'], DATE);
});

test('redact keeps secrets out of printed request summaries', () => {
  process.env.KINE_SPIKE_BYTEPLUS_SECRET_KEY = SK;
  const printed = JSON.stringify(redact({ note: `sk is ${SK}`, headers: { Authorization: 'HMAC-SHA256 Signature=abc' } }));
  assert.ok(!printed.includes(SK));
  assert.ok(!printed.includes('abc'));
  delete process.env.KINE_SPIKE_BYTEPLUS_SECRET_KEY;
});

// Carried from S1.7 review: refs source recorded; data-URI probe is weaker evidence.
test('refsSource distinguishes url from data-uri', () => {
  assert.equal(refsSource('https://example.invalid/a.png'), 'url');
  assert.equal(refsSource('data:image/png;base64,AAAA'), 'data-uri');
});
test('refsEvidence: data-URI probe is weaker, inconclusive stays inconclusive', () => {
  assert.deepEqual(refsEvidence('url', true), { verdict: true, strength: 'normal' });
  assert.deepEqual(refsEvidence('data-uri', true), { verdict: true, strength: 'weaker' });
  assert.deepEqual(refsEvidence('data-uri', null), { verdict: null, strength: 'none' });
  assert.equal(classifyRefsProbe(400, { error: { code: 'InvalidParameter.X' } }), true);
});

// S1.6: trusted-output probe body and verdict; group reuse (Q-S-15).
test('buildTrustedOutputBody: 480p / 4 s, one base64 data-URI image, role reference_image, return_last_frame explicit', () => {
  const b = buildTrustedOutputBody('data:image/png;base64,AAAA');
  assert.equal(b.resolution, '480p');
  assert.equal(b.duration, 4);
  assert.equal(b.return_last_frame, true);
  const img = b.content.find((c) => c.type === 'image_url') as { image_url: { url: string }; role: string };
  assert.equal(img.image_url.url, 'data:image/png;base64,AAAA');
  assert.equal(img.role, 'reference_image');
  assert.equal(b.content.filter((c) => c.type === 'image_url').length, 1);
});
test('buildTrustedOutputBody rejects a non data-URI input', () => {
  assert.throws(() => buildTrustedOutputBody('https://example.invalid/a.png'), /data URI/);
});
test('classifyTrustedOutput: accepted / real_person_detected / other 4xx / unknown', () => {
  assert.equal(classifyTrustedOutput(200, { id: 'cgt-1' }), 'accepted');
  assert.equal(classifyTrustedOutput(400, { error: { code: 'InputImageSensitiveContentDetected.PrivacyInformation' } }), 'real_person_detected');
  assert.equal(classifyTrustedOutput(400, { error: { code: 'InputTextSensitiveContentDetected.PrivacyInformation' } }), 'real_person_detected');
  assert.equal(classifyTrustedOutput(400, { error: { code: 'InputImageSensitiveContentDetected.PolicyViolation' } }), 'rejected_other');
  assert.equal(classifyTrustedOutput(400, { error: { code: 'InvalidParameter.X' } }), 'rejected_other');
  assert.equal(classifyTrustedOutput(500, null), 'inconclusive');
  assert.equal(classifyTrustedOutput(200, {}), 'inconclusive');
});
test('reusableGroupId reuses a saved group only for the same project', () => {
  assert.equal(reusableGroupId({ groupId: 'g1', project: 'default' }, 'default'), 'g1');
  assert.equal(reusableGroupId({ groupId: 'g1', project: 'other' }, 'default'), null);
  assert.equal(reusableGroupId({}, 'default'), null);
});
