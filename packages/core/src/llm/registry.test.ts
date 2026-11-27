import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import type { LlmBackend } from './backend';
import { LlmCapabilitiesSchema } from '@kine/schema';
import { createClaudeCliBackend } from './backends/claude-cli';
import { createLlmRegistry } from './registry';
import { KineErrorException } from '../errors';

const fake = (id: string): LlmBackend => ({
  id,
  displayName: id,
  auth: 'none',
  settingsSchema: z.object({}),
  capabilities: () => Promise.reject(new Error('unused')),
  detect: () => Promise.reject(new Error('unused')),
  checkAuth: () => Promise.reject(new Error('unused')),
  test: () => Promise.reject(new Error('unused')),
  run: () => Promise.reject(new Error('unused')),
  mapError: () => {
    throw new Error('unused');
  },
});

describe('LlmRegistry', () => {
  it('registers, gets and lists backends', () => {
    const r = createLlmRegistry();
    const a = fake('claude-cli');
    r.register(a);
    expect(r.get('claude-cli')).toBe(a);
    expect(r.list()).toEqual([a]);
  });
  it('default() is claude-cli unless another default id is given', () => {
    const r = createLlmRegistry();
    r.register(fake('claude-cli'));
    r.register(fake('other'));
    expect(r.default().id).toBe('claude-cli');
    const r2 = createLlmRegistry('other');
    r2.register(fake('other'));
    expect(r2.default().id).toBe('other');
  });
  it('unknown id throws llm_not_installed', () => {
    const r = createLlmRegistry();
    try {
      r.get('nope');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(KineErrorException);
      expect((e as KineErrorException).kine.code).toBe('llm_not_installed');
    }
    expect(() => r.default()).toThrow(KineErrorException);
  });
  it('rejects duplicate ids', () => {
    const r = createLlmRegistry();
    r.register(fake('a'));
    expect(() => r.register(fake('a'))).toThrow(/duplicate/);
  });
});

describe('claude-cli backend object', () => {
  const mk = () =>
    createClaudeCliBackend({
      runner: { spawn: () => Promise.reject(new Error('unused')) },
      getOverridePath: () => '',
      now: () => 1,
    });
  it('declares the 08 §1 capabilities', async () => {
    const c = await mk().capabilities();
    expect(c).toMatchObject({
      structuredOutput: 'native-schema',
      vision: true,
      fileAccess: 'tool-read',
      sessions: true,
      streaming: true,
      usage: 'cost-estimate',
    });
    expect(c.effortLevels?.[0]).toBe('low');
    expect(c.effortLevels?.at(-1)).toBe('max');
    expect(LlmCapabilitiesSchema.safeParse(c).success).toBe(true);
  });
  it('checkAuth/test/run reject with llm_capability_missing until 1.12/1.21b', async () => {
    const b = mk();
    for (const call of [() => b.checkAuth(), () => b.test(), () => b.run({} as never, {} as never)]) {
      await expect(call()).rejects.toMatchObject({ kine: { code: 'llm_capability_missing' } });
    }
  });
});
