// scene.packPreview query (V8-T09, CT-02): registered, project stream, refuses without a film.
import { describe, expect, it } from 'vitest';
import { querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './scene-pack-preview';

describe('scene.packPreview', () => {
  it('is discovered on the project stream with its contract registered', () => {
    expect(discoverQueries().get('scene.packPreview')?.stream).toBe('project');
    expect(querySchemas['scene.packPreview']).toBeDefined();
  });
  it('refuses when no project is open', () => {
    const ctx = { client: { id: 'c', permissions: [] }, now: 1, engine: {} as EngineContext } as Parameters<typeof query.handle>[0];
    expect(() => query.handle(ctx, { sceneId: '01JABCDEFGHJKMNPQRSTVWXYZ0' })).toThrow(/No film is open/);
  });
});
