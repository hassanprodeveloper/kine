import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import type { LlmBackend } from './backend';
import { LlmCapabilitiesSchema } from '@kine/schema';
import { createClaudeCliBackend } from './backends/claude-cli';
import { createLlmRegistry, checkCapabilities } from './registry';
import { createFakeBackend } from './backends/fake';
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
  openLogin: () => Promise.reject(new Error('unused')),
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

const declaring = (id: string, caps: Partial<import('@kine/schema').LlmCapabilities>, extra: Partial<LlmBackend> = {}): LlmBackend => ({
  ...fake(id),
  capabilities: () => Promise.resolve({ ...createFakeBackendCaps, ...caps }),
  ...extra,
});
let createFakeBackendCaps: import('@kine/schema').LlmCapabilities;

describe('checkCapabilities (18 §5 Declared capabilities)', () => {
  const noPaths = { paths: { resume: true, images: true } };
  const reject = async (b: LlmBackend) => {
    const e: unknown = await checkCapabilities(b).then(() => undefined, (x: unknown) => x);
    expect(e).toBeInstanceOf(KineErrorException);
    return (e as KineErrorException).kine;
  };
  it('rejects sessions without continue', async () => {
    createFakeBackendCaps = await createFakeBackend().capabilities();
    const k = await reject(declaring('x', { sessions: true, contextMode: 'replay', vision: false }, noPaths));
    expect(k.code).toBe('internal');
    expect(k.message).toBe('LLM backend "x" declares sessions but has no continue()');
  });
  it('rejects contextMode session without a resume path', async () => {
    const k = await reject(declaring('x', { sessions: false, contextMode: 'session', vision: false }, { paths: { images: true } }));
    expect(k.code).toBe('internal');
    expect(k.message).toBe('LLM backend "x" declares contextMode "session" but has no resume path');
  });
  it('rejects vision without an image path', async () => {
    const k = await reject(declaring('x', { sessions: false, contextMode: 'replay', vision: true }, { paths: { resume: true } }));
    expect(k.code).toBe('internal');
    expect(k.message).toBe('LLM backend "x" declares vision but has no image path');
  });
  it('accepts the fake in each mode and the claude-cli backend', async () => {
    await expect(checkCapabilities(createFakeBackend())).resolves.toBeUndefined();
    await expect(checkCapabilities(createFakeBackend({ capabilities: { contextMode: 'session' } }))).resolves.toBeUndefined();
    await expect(checkCapabilities(createFakeBackend({ capabilities: { sessions: false } }))).resolves.toBeUndefined();
    await expect(checkCapabilities(createClaudeCliBackend({ runner: { spawn: () => Promise.reject(new Error('unused')) }, getOverridePath: () => '', now: () => 1 }))).resolves.toBeUndefined();
  });
  it('verify() rejects when one registered backend fails', async () => {
    createFakeBackendCaps = await createFakeBackend().capabilities();
    const r = createLlmRegistry();
    r.register(createFakeBackend());
    await expect(r.verify()).resolves.toBeUndefined();
    r.register(declaring('bad', { sessions: true }, noPaths));
    await expect(r.verify()).rejects.toBeInstanceOf(KineErrorException);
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
      contextMode: 'session',
    });
    expect(c.effortLevels?.[0]).toBe('low');
    expect(c.effortLevels?.at(-1)).toBe('max');
    expect(LlmCapabilitiesSchema.safeParse(c).success).toBe(true);
  });
  it('implements run and continue (1.21b; behaviour in claude-cli/run.test.ts)', () => {
    const b = mk();
    expect(typeof b.run).toBe('function');
    expect(typeof b.continue).toBe('function');
  });
});
