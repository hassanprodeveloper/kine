import { ProjectSnapshotResultSchema, ScriptVersionsResultSchema } from '@kine/schema';
import { createKineClient } from '@kine/schema/client';
import { describe, expect, it } from 'vitest';
import { parseSnapshot, seedFromSnapshot } from '../../store/project-stream';
import { LIVE_PROJECT_ID, LIVE_SEEDS } from './seed';
import { createStubPort } from './stub-client';

describe('live fixture seeds', () => {
  it('covers the three seeded screens', () => {
    expect(Object.keys(LIVE_SEEDS).sort()).toEqual(['canvas-app-view', 'canvas-full-pipeline', 'scene-review']);
  });

  for (const [name, seed] of Object.entries(LIVE_SEEDS)) {
    it(`${name}: parses with the project-snapshot schema and seeds the store`, () => {
      expect(() => ProjectSnapshotResultSchema.parse(seed.snapshot)).not.toThrow();
      expect(() => ScriptVersionsResultSchema.parse(seed.scriptVersions)).not.toThrow();
      const entities = seedFromSnapshot(parseSnapshot(seed.snapshot));
      expect(entities['project']![LIVE_PROJECT_ID]).toMatchObject({ name: 'The Last Ferry' });
      expect(Object.keys(entities['nodes']!)).toHaveLength(9);
      // Every sheet node has its subject, every shots node its scene.
      for (const n of seed.snapshot.nodes) {
        if (n.type === 'sheet') expect(seed.snapshot.subjects.some((s) => s.node_id === n.id)).toBe(true);
        if (n.type === 'shots') expect(seed.snapshot.scenes.some((s) => s.id === n.ref_id && s.shots_node_id === n.id)).toBe(true);
      }
    });
  }
});

describe('stub port', () => {
  it('answers queries from the seed and records commands', async () => {
    const seed = LIVE_SEEDS['canvas-full-pipeline']!;
    const port = createStubPort(seed);
    const client = createKineClient(port);
    const stream = `project:${LIVE_PROJECT_ID}` as const;
    await expect(client.query('project.snapshot', {}, stream)).resolves.toEqual(seed.snapshot);
    await expect(client.query('script.versions', {}, stream)).resolves.toEqual(seed.scriptVersions);
    await expect(client.query('take.detail', { takeId: 'x' } as never, stream)).rejects.toThrow('no seed');
    await expect(client.command('node.update', { id: 'n', x: 1, y: 2 }, stream)).resolves.toBeNull();
    expect(port.commands).toEqual([{ type: 'node.update', payload: { id: 'n', x: 1, y: 2 }, stream }]);
  });
});
