import { ProjectSnapshotResultSchema, SceneDetailResultSchema, ScriptVersionsResultSchema } from '@kine/schema';
import { createKineClient } from '@kine/schema/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { countAllApproved, ScenesNodeView, sortedScenes } from '../../nodes/ScenesNode';
import { parseSnapshot, seedFromSnapshot } from '../../store/project-stream';
import { rightPanelFor } from '../../store';
import { LIVE_PROJECT_ID, LIVE_SEEDS } from './seed';
import { createStubPort } from './stub-client';

describe('live fixture seeds', () => {
  it('covers the five seeded screens', () => {
    expect(Object.keys(LIVE_SEEDS).sort()).toEqual(['canvas-app-view', 'canvas-full-pipeline', 'scene-approve-confirm', 'scene-approved', 'scene-review']);
  });

  for (const [name, seed] of Object.entries(LIVE_SEEDS)) {
    it(`${name}: parses with the project-snapshot schema and seeds the store`, () => {
      expect(() => ProjectSnapshotResultSchema.parse(seed.snapshot)).not.toThrow();
      expect(() => ScriptVersionsResultSchema.parse(seed.scriptVersions)).not.toThrow();
      // Every scene has its `scene.detail` answer, in the query's schema (S2-T11a).
      expect(Object.keys(seed.sceneDetails ?? {}).sort()).toEqual(seed.snapshot.scenes.map((s) => s.id).sort());
      for (const d of Object.values(seed.sceneDetails ?? {})) expect(() => SceneDetailResultSchema.parse(d)).not.toThrow();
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

describe('scene-review seed (S2-T11a)', () => {
  it('selects a seeded scene, so the live screen opens the scene panel', () => {
    const seed = LIVE_SEEDS['scene-review']!;
    expect(seed.selection?.kind).toBe('scene');
    const scene = seed.snapshot.scenes.find((s) => s.id === seed.selection?.id);
    expect(scene?.slugline).toBe('EXT. OPEN WATER - NIGHT');
    expect(seed.sceneDetails?.[scene!.id]).toMatchObject({ number: 5, approved: false, characterCount: 3 });
    expect(rightPanelFor(seed.selection ?? null)).toBe('scene');
  });

  it('every asset id the panel shows has a media entry (the five locked sheets, PLAN §3 rule 8)', () => {
    const seed = LIVE_SEEDS['scene-review']!;
    const d = seed.sceneDetails![seed.selection!.id]!;
    const shown = [...d.characters, ...(d.location === null ? [] : [d.location]), ...d.props].map((u) => u.lookUsed?.lockedAssetId);
    expect(shown).toHaveLength(5);
    expect(new Set(shown).size).toBe(5);
    for (const id of shown) expect(seed.media?.[id as string]).toMatchObject({ kind: 'sheet' });
    expect(Object.keys(seed.media ?? {})).toHaveLength(5);
  });

  it('the live Scenes footer string for the seed (the `count` mask\'s replacement, U31)', () => {
    const seed = LIVE_SEEDS['scene-review']!;
    const entities = seedFromSnapshot(parseSnapshot(seed.snapshot));
    const scenes = sortedScenes(entities['scenes']);
    expect(scenes).toHaveLength(6);
    const out = renderToStaticMarkup(
      createElement(ScenesNodeView, {
        state: 'ready',
        stateReason: null,
        approval: 'none',
        scenes,
        allApprovedCount: countAllApproved(scenes, entities['shots']),
        busy: false,
        error: null,
        onRow: () => undefined,
        onAdd: () => undefined,
        onRetry: () => undefined,
      }),
    );
    expect(out).toContain('6 scenes · 0 of 6 all approved');
  });

  it('the other seeds open no scene panel', () => {
    expect(LIVE_SEEDS['canvas-full-pipeline']!.selection).toBeUndefined();
    expect(LIVE_SEEDS['canvas-app-view']!.selection?.kind).toBe('node');
  });
});

describe('scene-approve-confirm and scene-approved seeds (S2-T11b)', () => {
  const sceneOf = (name: string) => {
    const seed = LIVE_SEEDS[name]!;
    const scene = seed.snapshot.scenes.find((s) => s.id === seed.selection?.id);
    return { seed, scene, detail: seed.sceneDetails![scene!.id]! };
  };

  it('scene-approve-confirm is scene-review with the confirmation open for the selected scene', () => {
    const { seed, scene, detail } = sceneOf('scene-approve-confirm');
    expect(scene?.slugline).toBe('EXT. OPEN WATER - NIGHT');
    expect(detail).toMatchObject({ number: 5, approved: false, status: 'not_approved' });
    expect(seed.ui?.approveSceneId).toBe(scene!.id);
    expect(rightPanelFor(seed.selection ?? null)).toBe('scene');
    expect(seed.media).toEqual(LIVE_SEEDS['scene-review']!.media);
  });

  it('scene-review and scene-approved open no confirmation', () => {
    expect(LIVE_SEEDS['scene-review']!.ui).toBeUndefined();
    expect(LIVE_SEEDS['scene-approved']!.ui).toBeUndefined();
  });

  it('scene-approved selects S04 (SCENE_APPROVED), approved and without a Shots node, with its five sheets served', () => {
    const { seed, scene, detail } = sceneOf('scene-approved');
    expect(scene).toMatchObject({ slugline: 'INT. FERRY CABIN - NIGHT', shots_node_id: null });
    expect(scene!.approved_at).not.toBeNull();
    expect(detail).toMatchObject({ number: 4, approved: true, status: 'approved', shotsNodeId: null, characterCount: 3 });
    expect(rightPanelFor(seed.selection ?? null)).toBe('scene');
    const shown = [...detail.characters, ...(detail.location === null ? [] : [detail.location]), ...detail.props].map((u) => u.lookUsed?.lockedAssetId);
    expect(shown).toHaveLength(5);
    for (const id of shown) expect(seed.media?.[id as string]).toMatchObject({ kind: 'sheet' });
  });

  it('every other scene stays as in scene-review (S05 is not approved there)', () => {
    const review = LIVE_SEEDS['scene-review']!.snapshot.scenes;
    const approved = LIVE_SEEDS['scene-approved']!.snapshot.scenes;
    expect(approved.map((s) => s.id)).toEqual(review.map((s) => s.id));
    expect(review[4]!.approved_at).toBeNull();
    expect(approved[4]!.approved_at).toBeNull();
  });
});

describe('stub port', () => {
  it('answers scene.detail from the seed by scene id', async () => {
    const seed = LIVE_SEEDS['scene-review']!;
    const client = createKineClient(createStubPort(seed));
    const stream = `project:${LIVE_PROJECT_ID}` as const;
    const id = seed.selection!.id;
    await expect(client.query('scene.detail', { sceneId: id }, stream)).resolves.toEqual(seed.sceneDetails![id]);
    await expect(client.query('scene.detail', { sceneId: '01JFX000000000000000000099' }, stream)).rejects.toThrow('no seed');
  });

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
