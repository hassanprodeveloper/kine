// film.context (V17-T11): registered; null before any revision (the command test covers the newest text).
import { describe, expect, it } from 'vitest';
import { bootLlm, useTempDir, type Result } from '../commands/llm-boot.testlib';
import { discoverQueries } from './registry';

useTempDir('kine-fctxq-');
describe('film.context', () => {
  it('is registered on the project stream and is null before a revision', async () => {
    expect(discoverQueries().get('film.context')?.stream).toBe('project');
    const r = await bootLlm([], null);
    expect((await r.query('film.context', {})) as Extract<Result, { ok: true }>).toMatchObject({ ok: true, data: null });
  });
});
