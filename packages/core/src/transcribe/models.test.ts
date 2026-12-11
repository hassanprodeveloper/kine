import { TRANSCRIBE_MODEL_IDS } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { ALLOWED_MODEL_HOSTS, DEFAULT_TRANSCRIBE_MODEL_ID, isAllowedModelHost, TRANSCRIBE_MODELS } from './models';

describe('transcribe manifest (E8-T01b)', () => {
  it('ids equal the schema enum, in order', () => {
    expect(TRANSCRIBE_MODELS.map((m) => m.id)).toEqual([...TRANSCRIBE_MODEL_IDS]);
    expect(TRANSCRIBE_MODEL_IDS).toContain(DEFAULT_TRANSCRIBE_MODEL_ID);
  });
  it('totals equal the sum of the files', () => {
    for (const m of TRANSCRIBE_MODELS) expect(m.totalBytes, m.id).toBe(m.files.reduce((n, f) => n + f.bytes, 0));
  });
  it('pins a 40-hex revision and 64-hex sha256 on every onnx file', () => {
    for (const m of TRANSCRIBE_MODELS) {
      expect(m.revision).toMatch(/^[0-9a-f]{40}$/);
      for (const f of m.files) {
        if (f.path.endsWith('.onnx')) expect(f.sha256, f.path).toMatch(/^[0-9a-f]{64}$/);
        expect(f.path.startsWith('/') || f.path.includes('..')).toBe(false);
      }
    }
  });
  it('allows huggingface.co and hf.co hosts only', () => {
    expect(ALLOWED_MODEL_HOSTS).toContain('huggingface.co');
    expect(isAllowedModelHost('huggingface.co')).toBe(true);
    expect(isAllowedModelHost('cas-server.xethub.hf.co')).toBe(true);
    expect(isAllowedModelHost('us.aws.cdn.hf.co')).toBe(true);
    expect(isAllowedModelHost('evilhf.co')).toBe(false);
    expect(isAllowedModelHost('hf.co.evil.com')).toBe(false);
    expect(isAllowedModelHost('example.com')).toBe(false);
  });
});
