import { EditorProjectSchema, ShotPromptPreviewResultSchema, FilmContextResultSchema, ProjectPreferencesResultSchema, StyleCandidatesResultSchema, CreditsLedgerSchema, DirectorLastReviewResultSchema, TreatmentGetResultSchema, DirectorStoryResultSchema, TreatmentDifferResultSchema, LessonsListResultSchema, TakeDetailResultSchema, TakeIssuesResultSchema, TakeReviseEstimateResultSchema, CatalogModelsResultSchema, ProjectsListResultSchema, StudioHistoryResultSchema, ProjectSnapshotResultSchema, ProviderListResultSchema, StorageFreeSpaceResultSchema, TrackerActivityResultSchema, TrackerRunningResultSchema, SceneDetailResultSchema, ScriptVersionsResultSchema } from '@kine/schema';
import { hexColor } from '../../editor/render/graphics/params';
import { createKineClient } from '@kine/schema/client';
import { ReactFlowProvider } from '@xyflow/react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { countApproved, ScenesNodeView, sortedScenes } from '../../nodes/ScenesNode';
import { parseSnapshot, seedFromSnapshot } from '../../store/project-stream';
import { rightPanelFor } from '../../store';
import { selectShotsSummary, shotsCardKey } from '../../nodes/ShotsNode';
import { mediaUrl, selectCardView, setMediaResolver } from '../../cards/GenerationCard';
import { clockLabel } from '../../cards/badge';
import { SHOTS, POSTER, POSTER_SHADE } from '../canvas-data';
import { mediaUrls } from './media';
import { LIVE_PROJECT_ID, LIVE_SEEDS, SEED_LESSON_IDS, STUDIO_REPORT_TAKE_ID } from './seed';
import { answerQuery, createStubPort } from './stub-client';

describe('live fixture seeds', () => {
  it('covers the six seeded screens, the C6 retry seed and the Home seed', () => {
    expect(Object.keys(LIVE_SEEDS).sort()).toEqual(['canvas-app-view', 'canvas-film-settings', 'canvas-full-pipeline', 'canvas-node-spec', 'compare-takes', 'editor-audio', 'editor-audio-cached', 'editor-captioned', 'editor-captions', 'editor-effects', 'editor-empty', 'editor-export', 'editor-export-fail', 'editor-export-hold', 'editor-export-render', 'editor-film', 'editor-generating', 'editor-offers', 'editor-overlays', 'editor-sounds', 'editor-sync', 'elements-daniel', 'elements-maya', 'elements-no-props', 'elements-sarah', 'elements-tess', 'home-a-empty', 'home-a-history', 'node-retry', 'report-issue', 'scene-approve-confirm', 'scene-approved', 'scene-review', 'script-panel', 'script-panel-draft', 'shot-cuts', 'shot-fix-issues', 'shot-fix-issues-fails', 'shot-fix-override', 'shot-fix-override-refused', 'shot-write-prompt', 'shot-write-prompt-spec']);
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
      // The pipeline seeds have nine nodes (Idea, Film, Video editor included, A-10; the Elements node, S8-T04; no sheet nodes, DL-71); the node-spec seed has the one Elements node (DL-71).
      expect(Object.keys(entities['nodes']!)).toHaveLength(name === 'canvas-node-spec' ? 1 : name === 'home-a-history' || name === 'home-a-empty' ? 0 : 9);
      // No sheet nodes (DL-71); every shots node has its scene.
      for (const n of seed.snapshot.nodes) {
        expect(n.type).not.toBe('sheet');
        if (n.type === 'shots') expect(seed.snapshot.scenes.some((s) => s.id === n.ref_id && s.shots_node_id === n.id)).toBe(true);
      }
    });
  }
});

describe('status bar answers (S5-T09b)', () => {
  it('every seed carries 412 GB free, one running generation and the provider rows, in the query schemas', async () => {
    const { answerQuery } = await import('./stub-client');
    for (const seed of Object.values(LIVE_SEEDS)) {
      expect(StorageFreeSpaceResultSchema.parse(answerQuery(seed, 'storage.freeSpace'))).toMatchObject({ freeBytes: 412 * 10 ** 9 });
      expect(TrackerActivityResultSchema.parse(answerQuery(seed, 'tracker.activity'))).toEqual({ running: seed.projects === undefined ? 1 : 2 });
      const { providers } = ProviderListResultSchema.parse(answerQuery(seed, 'provider.list'));
      expect(providers.map((p) => [p.name, p.state]).filter(([n]) => n !== 'Freesound')).toEqual([['BytePlus', 'connected'], ['Kling', 'not_connected']]);
    }
  });
});

describe('running generations answer (DL-83)', () => {
  it('every seed answers tracker.running with two projects and a studio item, in the query schema', async () => {
    const { answerQuery } = await import('./stub-client');
    for (const seed of Object.values(LIVE_SEEDS)) {
      const { groups } = TrackerRunningResultSchema.parse(answerQuery(seed, 'tracker.running'));
      expect(groups.map((g) => g.projectName)).toEqual(['The Last Ferry', 'Card Film', 'Studio']);
      expect(groups[0]!.items.map((i) => i.kind)).toEqual(['sheet', 'shot_video']);
      expect(groups[2]!.items.map((i) => i.kind)).toEqual(['studio']);
    }
  });
});

describe('Film and Video editor nodes (S4-T13, A-10)', () => {
  it('every pipeline seed holds exactly one film:root and one editor:root node at the W8 columns', () => {
    for (const [name, seed] of Object.entries(LIVE_SEEDS)) {
      if (name === 'canvas-node-spec' || name === 'home-a-history' || name === 'home-a-empty') continue;
      const ends = seed.snapshot.nodes.filter((n) => n.type === 'film' || n.type === 'editor');
      expect(ends.map((n) => [n.type, n.idem_key, n.state, n.x, n.y])).toEqual([['film', 'film:root', 'ready', 2568, 0], ['editor', 'editor:root', 'ready', 3108, 0]]);
    }
  });
});

describe('Idea node (S4-T14, W1, W5)', () => {
  it('every pipeline seed holds one idea node at the reference origin with its content; the node-spec seed has none', () => {
    for (const [name, seed] of Object.entries(LIVE_SEEDS)) {
      const ideas = seed.snapshot.nodes.filter((n) => n.type === 'idea');
      if (name === 'home-a-history' || name === 'home-a-empty') continue;
      if (name === 'canvas-node-spec') {
        expect(ideas).toHaveLength(0);
        continue;
      }
      expect(ideas.map((n) => [n.x, n.y, n.state])).toEqual([[0, 0, 'ready']]);
      expect(seed.ideas?.[ideas[0]!.id]).toMatchObject({ structure: '3 acts · 9 beats', chips: ['Drama', 'Quiet', '24 min', 'Adults'] });
    }
  });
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
    // The seed also serves the shot posters (S2-T15); the sheets are the five `sheet` entries.
    expect(Object.values(seed.media ?? {}).filter((m) => m.kind === 'sheet')).toHaveLength(5);
  });

  it('the live Scenes footer string for the seed (the `count` mask\'s replacement, U31): S01, S03 and S04 are approved (DL-91)', () => {
    const seed = LIVE_SEEDS['scene-review']!;
    const entities = seedFromSnapshot(parseSnapshot(seed.snapshot));
    const scenes = sortedScenes(entities['scenes']);
    expect(scenes).toHaveLength(6);
    const out = renderToStaticMarkup(
      createElement(ReactFlowProvider, null, createElement(ScenesNodeView, {
        nodeId: 'scenes-node',
        state: 'ready',
        stateReason: null,
        approval: 'none',
        scenes,
        approvedCount: countApproved(scenes),
        busy: false,
        error: null,
        onRow: () => undefined,
        onAdd: () => undefined,
        onRetry: () => undefined,
      })),
    );
    expect(out).toContain('6 scenes · 3 of 6 approved');
  });

  it('the canvas-full-pipeline seed ends with a 120-character slugline (DL-91 no-sideways-scroll)', () => {
    const scenes = LIVE_SEEDS['canvas-full-pipeline']!.snapshot.scenes;
    expect(scenes[scenes.length - 1]!.slugline).toHaveLength(120);
    expect(scenes.slice(0, -1).every((s) => (s.slugline ?? '').length < 60)).toBe(true);
  });

  it('the canvas-full-pipeline seed carries a template guide with the six headings (S18-T06)', () => {
    const g = LIVE_SEEDS['canvas-full-pipeline']!.guide!;
    expect(g).toMatchObject({ state: 'basic', source: 'template', rev: 1 });
    expect(g.markdown!.match(/^## /gm)).toHaveLength(6);
  });

  it('the canvas-full-pipeline seed carries a film brief (S17-T05)', () => {
    expect(LIVE_SEEDS['canvas-full-pipeline']!.snapshot.project.brief).toMatchObject({ type: 'drama', style: 'cinematic_realism' });
  });

  it('the other seeds open no scene panel', () => {
    expect(LIVE_SEEDS['canvas-full-pipeline']!.selection?.kind).toBe('card'); // SH02 of S02 (S4-T09): a card opens the inspector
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
    expect(LIVE_SEEDS['scene-review']!.ui?.approveSceneId).toBeUndefined();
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

describe('shot card seed (S2-T15)', () => {
  const shotsNodes = (name: string) => {
    const seed = LIVE_SEEDS[name]!;
    const entities = seedFromSnapshot(parseSnapshot(seed.snapshot));
    const state = { entities } as Parameters<typeof shotsCardKey>[0];
    const nodes = seed.snapshot.nodes.filter((n) => n.type === 'shots');
    return { seed, entities, state, nodes };
  };

  // The node-spec seed has no Shots node (S2-T17).
  for (const name of Object.keys(LIVE_SEEDS).filter((n) => n !== 'canvas-node-spec' && n !== 'home-a-history' && n !== 'home-a-empty')) {
    it(`${name}: every Shots node holds exactly the cards SHOTS draws, in order (5, 5 and 3)`, () => {
      const { seed, state, nodes, entities } = shotsNodes(name);
      expect(nodes).toHaveLength(SHOTS.length);
      nodes.forEach((n, i) => {
        const ids = shotsCardKey(state, n.id).split(',');
        expect(ids).toHaveLength(SHOTS[i]!.cards.length);
        const folders = ids.map((id) => (entities['shots']![(entities['cards']![id] as { shot_id: string }).shot_id] as { folder_name: string }).folder_name);
        expect(folders).toEqual(SHOTS[i]!.cards.map((c) => c.shotId));
      });
      expect(seed.snapshot.cards.filter((c) => c.kind === 'shot_video')).toHaveLength(13);
    });
  }

  it('each card is in the state its spec names, as far as rows express it', () => {
    const { seed } = shotsNodes('canvas-full-pipeline');
    const stateOfCard = (cardId: string): string => {
      const card = seed.snapshot.cards.find((c) => c.id === cardId)!;
      const take = seed.snapshot.takes.find((t) => t.id === card.current_take_id);
      if (take === undefined) return 'none';
      return seed.snapshot.attempts.find((a) => a.take_id === take.id)!.state;
    };
    const all = Object.values(seed.snapshot.shotsCards).flat();
    expect(all.map(stateOfCard)).toEqual([
      ...Array(5).fill('ready'), // S01 approved
      'ready', 'ready', 'generating', 'none', 'none', // S02 (SH04 waits: no take or attempt, W23)
      'none', 'none', 'none', // S03 preparing
    ]);
    const approvedShots = seed.snapshot.shots.filter((s) => s.approved_at !== null);
    expect(approvedShots).toHaveLength(6);
    expect(seed.snapshot.nodes.filter((n) => n.type === 'shots').map((n) => n.state)).toEqual(['ready', 'working', 'preparing']);
  });

  it('node-retry seed (C6): S02 Shots interrupted, S03 failed, cards kept', () => {
    const seed = LIVE_SEEDS['node-retry']!;
    expect(seed.snapshot.nodes.filter((n) => n.type === 'shots').map((n) => n.state)).toEqual(['ready', 'interrupted', 'failed']);
    expect(Object.values(seed.snapshot.shotsCards).flat()).toHaveLength(13);
  });

  it('the Shots head sub and footer summary of the seeded S01, S02 and S03 (the `count` masks\' replacement)', () => {
    const { state, nodes } = shotsNodes('canvas-full-pipeline');
    const got = nodes.map((n) => selectShotsSummary(state, n.id, shotsCardKey(state, n.id)));
    expect(got.map((g) => [g.sub, g.summary])).toEqual([
      ['5 shots · 1:00', '5 of 5 approved'],
      ['5 shots · 0:36', '1 of 5 approved'],
      // S03 is preparing: the reference draws "Splitting scene" and "Claude is splitting the scene into shots" (SHOTS s03).
      ['Splitting scene', 'Claude is splitting the scene into shots'],
    ]);
  });

  it('serves every seeded poster as its POSTER placeholder through the poster URL, and today\'s URL without the override', () => {
    const { seed } = shotsNodes('canvas-full-pipeline');
    const posters = Object.entries(seed.media ?? {}).filter(([, m]) => m.kind === 'poster');
    expect(posters).toHaveLength(7); // five approved on S01, SH01 approved and SH02 ready on S02
    const [assetId, spec] = posters[0]!;
    expect(spec).toEqual({ kind: 'poster', color: POSTER.a, shade: POSTER_SHADE });
    expect(mediaUrl(LIVE_PROJECT_ID, assetId, 'poster')).toBe(`app-media://p/${LIVE_PROJECT_ID}/${assetId}?v=poster`);
    const urls = mediaUrls(seed.media!, 'fill');
    setMediaResolver((_p, id, kind) => (kind === 'poster' && seed.media![id]?.kind === 'poster' ? (urls[id] ?? null) : null));
    try {
      expect(mediaUrl(LIVE_PROJECT_ID, assetId, 'poster')).toBe(urls[assetId]);
      expect(decodeURIComponent(urls[assetId]!)).toContain(POSTER.a);
      expect(mediaUrl(LIVE_PROJECT_ID, assetId, 'proxy')).toBe(`app-media://p/${LIVE_PROJECT_ID}/${assetId}?v=proxy`);
    } finally {
      setMediaResolver(null);
    }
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

  it('answers skill.list and skill.selection (S6-T26): empty by default, the seed\'s when set', async () => {
    const { answerQuery } = await import('./stub-client');
    const seed = LIVE_SEEDS['canvas-full-pipeline']!;
    expect(answerQuery(seed, 'skill.list')).toEqual([]);
    expect(answerQuery(seed, 'skill.selection', {})).toEqual({ names: [] });
    expect(answerQuery({ ...seed, skills: [], skillSelection: ['a'] }, 'skill.selection', {})).toEqual({ names: ['a'] });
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

describe('stub port layout hook (DL-74)', () => {
  afterEach(() => {
    delete (globalThis as { __kineFixtureLayout?: unknown }).__kineFixtureLayout;
  });

  it('answers canvas.arrange through the hook and sends the moves as a node.upserted frame', async () => {
    const seed = LIVE_SEEDS['canvas-full-pipeline']!;
    const id = seed.snapshot.nodes[0]!.id;
    const calls: unknown[] = [];
    (globalThis as { __kineFixtureLayout?: unknown }).__kineFixtureLayout = async (type: string, payload: unknown, current: unknown[]) => {
      calls.push({ type, payload, n: current.length });
      return [{ id, x: 7, y: 9 }];
    };
    const client = createKineClient(createStubPort(seed));
    const stream = `project:${LIVE_PROJECT_ID}` as const;
    const frames: { events: { type: string; entityId: string; data: unknown }[] }[] = [];
    client.subscribe(stream, 0, (f) => frames.push(f as never));
    await expect(client.command('canvas.arrange', { nodes: [], edges: [] }, stream)).resolves.toEqual({ moved: 1 });
    await expect(client.command('node.place', { id, x: 1, y: 2, nodes: [] }, stream)).resolves.toEqual({ id, x: 7, y: 9 });
    expect(calls).toHaveLength(2);
    expect(frames).toHaveLength(2);
    expect(frames[0]!.events).toMatchObject([{ type: 'node.upserted', entityId: id, data: { x: 7, y: 9 } }]);
  });
});

describe('canvas-node-spec seed (S2-T17, DL-71)', () => {
  const seed = LIVE_SEEDS['canvas-node-spec']!;

  it('has one Elements node and the six subjects in reference order; no sheet nodes', () => {
    expect(seed.snapshot.nodes.map((n) => n.type)).toEqual(['elements']);
    expect(seed.snapshot.subjects.map((s) => s.name)).toEqual(['Ali', 'Ferry ticket', 'Ferry deck', 'Nadia', 'Lantern', 'Customs']);
    expect(seed.snapshot.subjects.map((s) => s.kind)).toEqual(['character', 'prop', 'location', 'character', 'prop', 'location']);
  });

  it('seeds the variants of the three sheets and none for the three empty ones', () => {
    const looksOf = (name: string) => seed.snapshot.looks.filter((l) => l.subject_id === seed.snapshot.subjects.find((s) => s.name === name)!.id).map((l) => l.name);
    expect(looksOf('Ali')).toEqual(['Jacket', 'Suit']);
    expect(looksOf('Ferry deck')).toEqual(['Dawn', 'Night', 'Storm']);
    expect(['Nadia', 'Lantern', 'Customs'].map(looksOf)).toEqual([[], [], []]);
  });
});

describe('pipeline seed (DL-71)', () => {
  it('has no sheet nodes', () => {
    const seed = LIVE_SEEDS['canvas-full-pipeline']!;
    expect(seed.snapshot.nodes.some((n) => n.type === 'sheet')).toBe(false);
    expect(seed.snapshot.nodes.filter((n) => n.type === 'elements')).toHaveLength(1);
  });

  it('the scenes drawn in the Ferry deck are its used-in count', () => {
    const seed = LIVE_SEEDS['canvas-full-pipeline']!;
    const deck = seed.snapshot.subjects.find((s) => s.name === 'Ferry deck')!;
    expect(seed.snapshot.scenes.filter((s) => s.location_subject_id === deck.id)).toHaveLength(3);
  });
});

describe('Edit with Claude seeds (S4-T06, A-34)', () => {
  for (const name of ['scene-review', 'scene-approve-confirm']) {
    it(`${name} carries the reference exchange, its chips and the draft in the store`, () => {
      const seed = LIVE_SEEDS[name]!;
      const id = seed.selection!.id;
      expect(seed.sceneEdits?.[id]?.edits).toEqual([
        {
          editId: expect.any(String),
          request: 'Move the engine failure to the start and make it rain.',
          reply: 'Updated the scene. The engine fails in the first line and the weather is rain.',
          changed: ['Scene text', 'Weather: rain'],
          undone: false,
        },
      ]);
      expect(seed.ui?.sceneEditDraft).toEqual({ sceneId: id, text: 'Give Mara a line about the radio.' });
    });
  }
  it('scene-approved seeds no exchange and no draft', () => {
    expect(LIVE_SEEDS['scene-approved']!.sceneEdits).toBeUndefined();
    expect(LIVE_SEEDS['scene-approved']!.ui?.sceneEditDraft).toBeUndefined();
  });
  it('the stub answers scene.edits from the seed, and an empty list for a scene without one', async () => {
    const { answerQuery } = await import('./stub-client');
    const seed = LIVE_SEEDS['scene-review']!;
    const id = seed.selection!.id;
    expect(answerQuery(seed, 'scene.edits', { sceneId: id })).toBe(seed.sceneEdits![id]);
    expect(answerQuery(seed, 'scene.edits', { sceneId: 'other' })).toEqual({ edits: [] });
  });
});

describe('shot looks seed (S4-T07, A-35)', () => {
  it('every card the design draws with avatars has one shot_look row per avatar, and the live card draws their initials', () => {
    const seed = LIVE_SEEDS['canvas-full-pipeline']!;
    const entities = seedFromSnapshot(parseSnapshot(seed.snapshot));
    const state = { entities, ui: { projectId: LIVE_PROJECT_ID } } as unknown as Parameters<typeof selectCardView>[0];
    const specs = SHOTS.flatMap((n) => n.cards);
    expect(seed.snapshot.cards).toHaveLength(specs.length);
    const drawn = seed.snapshot.cards.map((c, i) => ({ view: selectCardView(state, c.id), spec: specs[i]! }));
    for (const { view, spec } of drawn) {
      // The seeded subjects are Ali, Mara and Ferry deck, so the third initial is F (the design's "H" has no subject).
      expect(view.avatars === '' ? [] : view.avatars.split('|')).toEqual(spec.avatars === undefined ? [] : ['A', 'M', 'F'].slice(0, spec.avatars.length));
    }
    expect(drawn.some((d) => d.view.avatars === 'A|M|F')).toBe(true);
    expect(drawn.every((d) => d.spec.avatars !== undefined || d.view.avatars === '')).toBe(true);
  });
});

describe('approved cards, selection and clock (S4-T09)', () => {
  const seed = LIVE_SEEDS['canvas-full-pipeline']!;
  const entities = seedFromSnapshot(parseSnapshot(seed.snapshot));
  const state = { entities, ui: { projectId: LIVE_PROJECT_ID } } as unknown as Parameters<typeof selectCardView>[0];

  it('every approved SHOTS card has an approved, selected take with a poster; the footers count them', () => {
    const specs = SHOTS.flatMap((n) => n.cards);
    seed.snapshot.cards.forEach((c, i) => {
      const view = selectCardView(state, c.id);
      expect(view.approved).toBe(specs[i]!.state === 'approved');
      if (specs[i]!.state === 'approved') expect(view.assetId).not.toBe('');
    });
    const nodes = seed.snapshot.nodes.filter((n) => n.type === 'shots');
    const summaries = nodes.map((n) => selectShotsSummary(entities ? ({ entities } as Parameters<typeof selectShotsSummary>[0]) : ({} as never), n.id, shotsCardKey({ entities } as Parameters<typeof shotsCardKey>[0], n.id)).summary);
    expect(summaries[0]).toBe('5 of 5 approved');
  });

  it('S02 SH02 is the selected card and the fixed clock is 42 s after the generating attempt was submitted', () => {
    expect(seed.selection?.kind).toBe('card');
    const card = seed.snapshot.cards.find((c) => c.id === seed.selection!.id)!;
    const shot = seed.snapshot.shots.find((s) => s.id === card.shot_id)!;
    expect(shot.folder_name).toBe('SH02');
    const generating = seed.snapshot.attempts.find((a) => a.state === 'generating')!;
    expect(seed.clock! - generating.submitted_at!).toBe(42_000);
    expect(clockLabel(seed.clock! - generating.submitted_at!)).toBe('0:42');
  });
});

describe('home-a-history seed (S5-T11a)', () => {
  const seed = LIVE_SEEDS['home-a-history']!;
  const history = (payload: object): { items: Array<{ modality: string; favorite: boolean }>; total: number } =>
    StudioHistoryResultSchema.parse(answerQuery(seed, 'studio.history', { limit: 60, ...payload })) as never;

  it('answers projects.list and studio.history in their schemas', () => {
    expect(() => ProjectsListResultSchema.parse(answerQuery(seed, 'projects.list'))).not.toThrow();
    expect(history({ type: 'all', favorites: false })).toMatchObject({ total: 128 });
    expect(history({ type: 'all', favorites: false }).items).toHaveLength(12);
  });

  it('filters like H12: type and Favorites combine and total follows the filtered set', () => {
    expect(history({ type: 'image', favorites: false }).total).toBe(4);
    expect(history({ type: 'image', favorites: true }).total).toBe(2);
    expect(history({ type: 'video', favorites: true }).total).toBe(1);
    expect(history({ type: 'all', favorites: true }).total).toBe(3);
  });
});

describe('home-a-history report seed (S20-T11)', () => {
  const seed = LIVE_SEEDS['home-a-history']!;
  it('seeds an issue and an estimate for a ready studio image take', () => {
    const row = (answerQuery(seed, 'studio.history', { limit: 60, type: 'all', favorites: false }) as { items: Array<{ takeId: string; modality: string; status: string }> }).items.find((i) => i.takeId === STUDIO_REPORT_TAKE_ID);
    expect(row).toMatchObject({ modality: 'image', status: 'ready' });
    expect(() => TakeIssuesResultSchema.parse(answerQuery(seed, 'take.issues', { takeId: STUDIO_REPORT_TAKE_ID }))).not.toThrow();
    expect(() => TakeReviseEstimateResultSchema.parse(answerQuery(seed, 'take.reviseEstimate', { fromTakeId: STUDIO_REPORT_TAKE_ID }))).not.toThrow();
  });
});

describe('home-a-history catalog (S5-T11b)', () => {
  const seed = LIVE_SEEDS['home-a-history']!;
  it('answers catalog.models with the five models and the Seedance option specs', () => {
    const r = CatalogModelsResultSchema.pick({ availability: true, optionSpecs: true }).parse(answerQuery(seed, 'catalog.models'));
    expect(r.availability).toHaveLength(5);
    expect(r.optionSpecs['seedance-2.5']!.map((s) => s.key)).toEqual(['aspect', 'duration', 'resolution', 'audio']);
  });
});

describe('home-a-empty seed (S5-T15, H16)', () => {
  const seed = LIVE_SEEDS['home-a-empty']!;
  it('answers studio.history with no rows and total 0, under every filter', () => {
    for (const payload of [{ type: 'all', favorites: false }, { type: 'image', favorites: true }]) {
      const r = StudioHistoryResultSchema.parse(answerQuery(seed, 'studio.history', { limit: 60, ...payload }));
      expect(r.items).toHaveLength(0);
      expect(r.total).toBe(0);
    }
  });
});

describe('elements seeds (DL-70, S8-T06)', () => {
  it('the pipeline seed has subjects of all three kinds in the one Elements node', () => {
    const seed = LIVE_SEEDS['canvas-full-pipeline']!;
    expect([...new Set(seed.snapshot.subjects.map((s) => s.kind))].sort()).toEqual(['character', 'location', 'prop']);
    const el = seed.snapshot.nodes.find((n) => n.type === 'elements')!;
    expect(seed.snapshot.subjects.every((s) => s.node_id === el.id)).toBe(true);
  });

  it('elements-no-props has characters and locations but no prop subject or look', () => {
    const seed = LIVE_SEEDS['elements-no-props']!;
    expect([...new Set(seed.snapshot.subjects.map((s) => s.kind))].sort()).toEqual(['character', 'location']);
    const ids = new Set(seed.snapshot.subjects.map((s) => s.id));
    expect(seed.snapshot.looks.every((l) => ids.has(l.subject_id))).toBe(true);
    expect(seed.snapshot.shotLooks.every((l) => ids.has(l.subject_id))).toBe(true);
  });
});

describe('elements-daniel seed (DL-80, S9-T06)', () => {
  const seed = LIVE_SEEDS['elements-daniel']!;
  const daniel = seed.snapshot.subjects.find((s) => s.name === 'Daniel')!;
  const mine = seed.snapshot.looks.filter((l) => l.subject_id === daniel.id);

  it('Daniel has the default look, an unused Look 2 and Look 3 used by a shot', () => {
    expect(mine.map((l) => l.name)).toEqual(['default', 'Look 2', 'Look 3']);
    const used = seed.snapshot.shotLooks.filter((l) => l.subject_id === daniel.id).map((l) => l.look_id);
    expect(used).toEqual([mine[2]!.id]);
  });

  it('the stub deletes an unused look with a look.removed frame and refuses a used one', async () => {
    const port = createStubPort(seed);
    const got: unknown[] = [];
    port.onMessage((m) => got.push(m));
    port.post({ kind: 'command', id: 'a', type: 'look.delete', payload: { lookId: mine[2]!.id }, stream: 'app' });
    port.post({ kind: 'command', id: 'b', type: 'look.delete', payload: { lookId: mine[1]!.id }, stream: 'app' });
    await Promise.resolve();
    await Promise.resolve();
    expect(got[0]).toMatchObject({ kind: 'result', id: 'a', ok: false, error: { code: 'locked', message: 'Used by 1 shot' } });
    expect(got[1]).toMatchObject({ kind: 'result', id: 'b', ok: true, data: { lookId: mine[1]!.id } });
    expect(got[2]).toMatchObject({ kind: 'frame', events: [{ type: 'look.removed', entityId: mine[1]!.id, data: { id: mine[1]!.id, subjectId: daniel.id } }] });
  });
});

describe('elements-sarah seed (DL-84, S12-T03)', () => {
  const seed = LIVE_SEEDS['elements-sarah']!;
  const sarah = seed.snapshot.subjects.find((s) => s.name === 'Sarah')!;
  const mine = seed.snapshot.looks.filter((l) => l.subject_id === sarah.id);

  it('Sarah has Variant 1 without a sheet and Variant 2 with a ready sheet and its image', () => {
    expect(mine.map((l) => [l.name, l.slug])).toEqual([['Variant 1', 'variant-1'], ['Variant 2', 'variant-2']]);
    const cards = seed.snapshot.cards.filter((c) => c.kind === 'sheet');
    expect(cards.map((c) => c.look_id)).toEqual([mine[1]!.id]);
    const take = seed.snapshot.takes.find((t) => t.card_id === cards[0]!.id)!;
    expect(take.status).toBe('ready');
    expect(seed.media?.[take.output_asset_id!]?.kind).toBe('sheet');
  });

  it('scene S03 uses Sarah (unlocked ready sheet as preview) and Ben (no sheet), and opens at start (DL-89)', () => {
    const cards = seed.snapshot.cards.filter((c) => c.kind === 'sheet');
    const asset = seed.snapshot.takes.find((t) => t.card_id === cards[0]!.id)!.output_asset_id;
    const s03 = seed.snapshot.scenes[2]!;
    const d = seed.sceneDetails![s03.id]!;
    expect(seed.selection).toEqual({ kind: 'scene', id: s03.id });
    expect(d.characters.map((c) => [c.name, c.lookUsed?.lockedAssetId ?? null, c.lookUsed?.previewAssetId ?? null])).toEqual([['Sarah', null, asset], ['Ben', null, null]]);
  });

  it('the stub answers look.create with a look.upserted frame for a new look of the subject', async () => {
    const port = createStubPort(seed);
    const got: unknown[] = [];
    port.onMessage((m) => got.push(m));
    port.post({ kind: 'command', id: 'a', type: 'look.create', payload: { subjectId: sarah.id, name: 'Variant 3' }, stream: 'app' });
    await Promise.resolve();
    await Promise.resolve();
    expect(got[0]).toMatchObject({ kind: 'result', id: 'a', ok: true });
    expect(got[1]).toMatchObject({ kind: 'frame', events: [{ type: 'look.upserted', data: { subject_id: sarah.id, name: 'Variant 3', slug: 'variant-3' } }] });
  });
});

describe('elements-maya seed (DL-86, S12-T05)', () => {
  it('Maya has an inferred look and personality, a script role and two empty fields', () => {
    const maya = LIVE_SEEDS['elements-maya']!.snapshot.subjects.find((s) => s.name === 'Maya')!;
    const f = maya.fields as Record<string, { value: string | null; source: string }>;
    expect(maya.kind).toBe('character');
    expect(f['look']).toMatchObject({ source: 'inferred' });
    expect(f['personality']).toMatchObject({ source: 'inferred' });
    expect(f['role']).toMatchObject({ source: 'script' });
    expect([f['ageRange']!.value, f['voiceDescription']!.value]).toEqual([null, null]);
  });
});

describe('canvas-full-pipeline video models (S14-T04, DL-93)', () => {
  const seed = LIVE_SEEDS['canvas-full-pipeline']!;
  it('has usable Seedance and Kling, an unusable Hailuo, and the shots SH04 (Hailuo) and SH05 (no model)', () => {
    const usable = seed.catalog!.availability.filter((a) => a.available && seed.catalog!.models.find((m) => m.id === a.modelId)?.modality === 'video').map((a) => a.modelId);
    expect(usable).toEqual(['seedance-2.5', 'kling-3.0']);
    expect(seed.catalog!.availability.find((a) => a.modelId === 'hailuo-02')!.available).toBe(false);
    const model = (f: string) => seed.snapshot.shots.filter((s) => s.folder_name === f).map((s) => s.model_id);
    expect(model('SH04').filter((m) => m !== null)).toEqual(['hailuo-02']);
    expect(model('SH05').every((m) => m === null)).toBe(true);
  });
});

describe('elements-tess seed (DL-98, S19-T06)', () => {
  const seed = LIVE_SEEDS['elements-tess']!;
  const tess = seed.snapshot.subjects.find((s) => s.name === 'Tess')!;
  const look = seed.snapshot.looks.find((l) => l.subject_id === tess.id)!;

  it('the look is locked on its first of two ready versions, and one shot uses it', () => {
    const card = seed.snapshot.cards.find((c) => c.look_id === look.id)!;
    const takes = seed.snapshot.takes.filter((t) => t.card_id === card.id);
    expect(takes.map((t) => [t.number, t.status])).toEqual([[1, 'ready'], [2, 'ready']]);
    expect(look.locked_sheet_asset_id).toBe(takes[0]!.output_asset_id);
    for (const t of takes) expect(seed.media?.[t.output_asset_id!]?.kind).toBe('sheet');
    expect(seed.snapshot.shotLooks.filter((l) => l.look_id === look.id)).toHaveLength(1);
  });
});

describe('lessons seed (DL-100, S21-T07)', () => {
  it('report-issue has one proposed and one approved lesson (schema-valid) and a take whose run was given the approved one', () => {
    const seed = LIVE_SEEDS['report-issue']!;
    expect(() => LessonsListResultSchema.parse({ lessons: seed.lessons })).not.toThrow();
    expect(seed.lessons!.map((l) => l.status)).toEqual(['proposed', 'approved']);
    expect(Object.values(seed.takeDetails!).flatMap((d) => d.lessonsUsed.map((l) => l.id))).toEqual([SEED_LESSON_IDS.approved]);
  });

  it('the stub answers lessons.list filtered by status', () => {
    const seed = LIVE_SEEDS['report-issue']!;
    expect((answerQuery(seed, 'lessons.list', { status: 'proposed' }) as { lessons: unknown[] }).lessons).toHaveLength(1);
    expect((answerQuery(seed, 'lessons.list', {}) as { lessons: unknown[] }).lessons).toHaveLength(2);
  });
});

describe('report-issue seed (DL-99, S20-T07)', () => {
  const seed = LIVE_SEEDS['report-issue']!;
  const [videoId, imageId] = Object.keys(seed.takeDetails!);

  it('has a ready video take that is a snapshot take, and a ready image take, each with schema-valid details and issues', () => {
    expect(seed.snapshot.takes.find((t) => t.id === videoId)?.status).toBe('ready');
    expect(seed.takeDetails![videoId!]!.media?.kind).toBe('video');
    expect(seed.takeDetails![imageId!]!.media?.kind).toBe('image');
    for (const d of Object.values(seed.takeDetails!)) expect(() => TakeDetailResultSchema.parse(d)).not.toThrow();
    for (const [takeId, issues] of Object.entries(seed.takeIssues!)) {
      expect(() => TakeIssuesResultSchema.parse({ issues })).not.toThrow();
      expect(issues.every((i) => i.takeId === takeId)).toBe(true);
    }
    expect(() => TakeReviseEstimateResultSchema.parse(seed.reviseEstimate)).not.toThrow();
    expect(seed.takeIssues![videoId!]!.map((i) => i.likelyCause)).toContain('random');
  });

  it('compare-takes has a revised video take (number 2, parent = the video take) with details; it is the card\'s current take (S20-T08)', () => {
    const cmp = LIVE_SEEDS['compare-takes']!;
    const child = cmp.snapshot.takes.find((t) => t.parent_take_id === videoId);
    expect(child).toMatchObject({ number: 2, status: 'ready' });
    expect(TakeDetailResultSchema.parse(cmp.takeDetails![child!.id]).take.number).toBe(2);
    expect(cmp.snapshot.cards.find((c) => c.id === child!.card_id)?.current_take_id).toBe(child!.id);
    expect(seed.snapshot.takes.some((t) => t.parent_take_id === videoId)).toBe(false);
  });

  it('the stub answers the queries and the three commands', async () => {
    expect(answerQuery(seed, 'take.detail', { takeId: videoId })).toBe(seed.takeDetails![videoId!]);
    expect(answerQuery(seed, 'take.reviseEstimate', { fromTakeId: videoId })).toBe(seed.reviseEstimate);
    const port = createStubPort(seed);
    const got: unknown[] = [];
    port.onMessage((m) => got.push(m));
    port.post({ kind: 'command', id: 'r1', type: 'take.reportIssue', payload: { takeId: videoId, note: 'x' } });
    port.post({ kind: 'command', id: 'r2', type: 'take.revise', payload: { fromTakeId: videoId, issueIds: ['a'], withLessons: true } });
    await Promise.resolve();
    expect(got).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'r1', ok: true }), expect.objectContaining({ id: 'r2', ok: true })]));
    expect(port.commands.map((c) => c.type)).toEqual(['take.reportIssue', 'take.revise']);
  });
});

describe('live catalog manifests feed the generation form (U0-T08)', () => {
  it.each(['canvas-full-pipeline', 'home-a-history'])('%s: every catalog model has params, rules and a draft capability', (name) => {
    const r = answerQuery(LIVE_SEEDS[name]!, 'catalog.models') as { models: { params?: unknown; rules?: unknown; capabilities: { draft?: { kind?: string } } }[] };
    expect(r.models.length).toBeGreaterThan(0);
    for (const m of r.models) {
      expect(Array.isArray(m.params)).toBe(true);
      expect(Array.isArray(m.rules)).toBe(true);
      expect(['native', 'none']).toContain(m.capabilities.draft?.kind);
    }
  });
});

describe('node dialog answers (U6-T05, A-U6-1)', () => {
  const full = ['canvas-full-pipeline', 'canvas-app-view'];
  it.each(full)('%s: every new answer parses with its schema result', (name) => {
    const seed = LIVE_SEEDS[name]!;
    const shotId = Object.keys(seed.promptPreviews ?? {})[0]!;
    const preview = ShotPromptPreviewResultSchema.parse(answerQuery(seed, 'shot.promptPreview', { shotId }));
    expect(preview).toMatchObject({ source: 'override' });
    expect(preview.chars).toBeLessThan(preview.maxChars);
    expect(preview.lint.filter((l) => l.severity === 'warn')).toHaveLength(1);
    const ctx = FilmContextResultSchema.parse(answerQuery(seed, 'film.context'));
    expect(ctx!.markdown.split(/\s+/).length).toBeLessThan(2500);
    expect(ProjectPreferencesResultSchema.parse(answerQuery(seed, 'project.preferences'))).toMatchObject({ styleLock: null });
    const cands = StyleCandidatesResultSchema.parse(answerQuery(seed, 'style.candidates'));
    expect(cands.assets).toHaveLength(2);
    for (const a of cands.assets) expect(seed.media?.[a.id]).toBeDefined();
    const ledger = CreditsLedgerSchema.parse(answerQuery(seed, 'credits.ledger'));
    expect(ledger.entries.map((e) => e.cleared)).toEqual([true, false]);
    expect(ledger.flags.map((f) => f.code)).toEqual(['licence_missing']);
    expect(DirectorLastReviewResultSchema.parse(answerQuery(seed, 'director.lastReview'))!.review.fixes.map((f) => f.area)).toEqual(['shots', 'sound']);
    const t = TreatmentGetResultSchema.parse(answerQuery(seed, 'treatment.get'))!.treatment;
    expect([t.structures.length, t.benchmark !== null, t.shotList.length, t.beats.length]).toEqual([3, true, 2, 3]);
    expect(DirectorStoryResultSchema.parse(answerQuery(seed, 'director.story')).findings).toHaveLength(1);
    expect(TreatmentDifferResultSchema.parse(answerQuery(seed, 'treatment.differ')).findings).toHaveLength(1);
  });
  it('a seed without the fields still answers undefined', () => {
    const seed = LIVE_SEEDS['scene-review']!;
    for (const q of ['shot.promptPreview', 'film.context', 'project.preferences', 'style.candidates', 'credits.ledger', 'director.lastReview', 'treatment.get', 'director.story', 'treatment.differ']) expect(answerQuery(seed, q, { shotId: 'x' })).toBeUndefined();
  });
});

describe('shot-cuts seed (A-U8-T05-1)', () => {
  const seed = LIVE_SEEDS['shot-cuts']!;
  it('carries two tiling cuts for the selected shot, answered only by this seed', () => {
    const shotId = Object.keys(seed.shotCuts ?? {})[0]!;
    expect(seed.snapshot.cards.find((c) => c.shot_id === shotId)?.id).toBe(seed.selection?.id);
    const r = answerQuery(seed, 'shot.cuts', { shotId }) as { cuts: { startSec: number; endSec: number }[] };
    expect(r.cuts.map((c) => [c.startSec, c.endSec])).toEqual([[0, 2], [2, 5]]);
    expect(answerQuery(LIVE_SEEDS['canvas-full-pipeline']!, 'shot.cuts', { shotId })).toBeUndefined();
  });
});

describe('editor-film seed (E1-T02b)', () => {
  const seed = LIVE_SEEDS['editor-film']!;
  it('assembles clips over at least two scenes from seeded poster assets, as an EditorProject', () => {
    const project = EditorProjectSchema.parse(seed.editorAssembled);
    const clips = project.tracks.main.elements;
    expect(clips.length).toBeGreaterThanOrEqual(2);
    expect(project.markers.length).toBeGreaterThanOrEqual(2);
    for (const c of clips) {
      expect(c.type === 'video' && seed.media?.[c.assetId]?.kind).toBe('poster');
      expect(c.duration).toBe(240_000);
    }
    expect(seed.ui?.view).toBe('editor');
  });
});

describe('editor-overlays seed (E6-T01d)', () => {
  const project = EditorProjectSchema.parse(LIVE_SEEDS['editor-overlays']!.editorAssembled);
  it('is editor-film plus Overlay 1 with a graphic, a sticker, a text and an image over the first 2 s', () => {
    expect(project.tracks.main.elements).toEqual(EditorProjectSchema.parse(LIVE_SEEDS['editor-film']!.editorAssembled).tracks.main.elements);
    const [track] = project.tracks.overlay;
    expect(track!.name).toBe('Overlay 1');
    expect(track!.elements.map((e) => e.type)).toEqual(['graphic', 'sticker', 'text', 'image']);
    expect(track!.elements.every((e) => e.startTime === 0 && e.duration === 240_000)).toBe(true);
    const [g, , t, i] = track!.elements;
    expect(g).toMatchObject({ definitionId: 'rectangle', params: { fill: hexColor(0xff0000) }, transform: { x: -600 } });
    expect(t).toMatchObject({ content: 'Title', transform: { y: 400 } });
    expect(i).toMatchObject({ assetId: 'img-fixture', opacity: 0.8, transform: { rotate: 15 } });
  });
});

describe('editor-effects seed (E7-T02c)', () => {
  const project = EditorProjectSchema.parse(LIVE_SEEDS['editor-effects']!.editorAssembled);
  it('is editor-overlays plus a Blur 30 effect on the rectangle and a blur background', () => {
    const rect = project.tracks.overlay[0]!.elements.find((e) => e.id === 'ov-graphic')!;
    expect(rect).toMatchObject({ effects: [{ id: 'blur-1', type: 'blur', params: { intensity: 30 }, enabled: true }] });
    expect(project.background).toEqual({ type: 'blur', intensity: 10 });
    const image = project.tracks.overlay[0]!.elements.find((e) => e.id === 'ov-image')!;
    expect(image).toMatchObject({ masks: [{ id: 'mask-1', type: 'ellipse', params: { feather: 0, inverted: false } }] });
    const plain = EditorProjectSchema.parse(LIVE_SEEDS['editor-overlays']!.editorAssembled);
    expect(project.tracks.overlay[0]!.elements.map((e) => e.id)).toEqual(plain.tracks.overlay[0]!.elements.map((e) => e.id));
    expect(plain.background).toBeUndefined();
  });
  it('fades the Title in: opacity keys 0 → 1 over the first second (E7-T04b)', () => {
    const title = project.tracks.overlay[0]!.elements.find((e) => e.id === 'ov-text')!;
    expect(title).toMatchObject({ animations: { opacity: { keys: [{ time: 0, value: 0 }, { time: 120_000, value: 1 }] } } });
    expect((EditorProjectSchema.parse(LIVE_SEEDS['editor-overlays']!.editorAssembled).tracks.overlay[0]!.elements.find((e) => e.id === 'ov-text') as { animations?: unknown }).animations).toBeUndefined();
  });
});

describe('editor-generating seed (E2-T02)', () => {
  const seed = LIVE_SEEDS['editor-generating']!;
  const project = EditorProjectSchema.parse(seed.editorAssembled);
  const els = project.tracks.main.elements;
  it('editor-film stays without slots', () => {
    expect(EditorProjectSchema.parse(LIVE_SEEDS['editor-film']!.editorAssembled).tracks.main.elements.every((e) => e.type === 'video')).toBe(true);
  });
  it('has a generating slot between two clips, named S001_SH02, over a card with a generating take', () => {
    const i = els.findIndex((e) => e.type === 'placeholder');
    expect(i).toBe(1);
    expect(els[0]!.type).toBe('video');
    expect(els[2]!.type).toBe('video');
    const slot = els[i]!;
    expect(slot.name).toBe('S001_SH02');
    const card = seed.snapshot.cards.find((c) => c.shot_id === (slot.type === 'placeholder' ? slot.shotId : ''))!;
    expect(card.selected_take_id).toBeNull();
    expect(seed.snapshot.takes.filter((t) => t.card_id === card.id).map((t) => t.status)).toContain('generating');
    expect(slot.startTime).toBe(els[0]!.startTime + els[0]!.duration);
    expect(els[2]!.startTime).toBe(slot.startTime + slot.duration);
  });
});

describe('editor-sync seed (E2-T03b)', () => {
  const seed = LIVE_SEEDS['editor-sync']!;
  const start = EditorProjectSchema.parse(seed.editorAssembled);
  const end = (p: typeof start): number => Math.max(...p.tracks.main.elements.map((e) => e.startTime + e.duration));
  it('has two steps whose projects parse and keep the start duration', () => {
    expect(seed.editorSyncSteps).toHaveLength(2);
    for (const step of seed.editorSyncSteps!) expect(end(EditorProjectSchema.parse(step.project))).toBe(end(start));
  });
  it('step 1 sends take, asset and card events and turns the first slot into a clip; step 2 fills the next slot', () => {
    const [one, two] = seed.editorSyncSteps!;
    expect(one!.events.map((e) => e.type)).toEqual(['take.upserted', 'asset.updated', 'card.upserted']);
    const slots = (p: typeof start) => p.tracks.main.elements.filter((e) => e.type === 'placeholder').length;
    expect(slots(one!.project)).toBe(slots(start) - 1);
    expect(slots(two!.project)).toBe(slots(start) - 2);
  });
});

describe('editor-offers seed (E2-T04)', () => {
  const seed = LIVE_SEEDS['editor-offers']!;
  it('every project parses; clips 2 and 3 are user-edited', () => {
    const cur = EditorProjectSchema.parse(seed.editor!.project);
    expect(cur.tracks.main.elements.slice(1, 3).map((e) => e.origin)).toEqual(['user', 'user']);
    for (const p of Object.values(seed.editorAccepted!)) EditorProjectSchema.parse(p);
    EditorProjectSchema.parse(seed.editorRebuild!.project);
    EditorProjectSchema.parse(seed.editorAssembled);
  });
  it('has a swap offer for clip 2 and a remove offer for clip 3, and the diff names them', () => {
    const els = seed.editor!.project.tracks.main.elements;
    expect(seed.editorOffers!.map((o) => [o.kind, o.elementId])).toEqual([['swap', els[1]!.id], ['remove', els[2]!.id]]);
    expect(seed.editorRebuild!.changes.map((c) => [c.kind, c.elementId])).toEqual([['replace', els[1]!.id], ['remove', els[2]!.id]]);
    expect(seed.editorAccepted![seed.editorOffers![0]!.id]!.tracks.main.elements[1]!.name).toBe(seed.editorOffers![0]!.newName);
  });
});

describe('editor-audio seed (E5-T02c)', () => {
  const project = EditorProjectSchema.parse(LIVE_SEEDS['editor-audio']!.editorAssembled);
  it('is editor-film plus Audio 1 with one audio element "Tone" over 0–2 s', () => {
    expect(project.tracks.main.elements).toEqual(EditorProjectSchema.parse(LIVE_SEEDS['editor-film']!.editorAssembled).tracks.main.elements);
    const [track] = project.tracks.audio;
    expect(track!.name).toBe('Audio 1');
    expect(track!.elements).toHaveLength(1);
    expect(track!.elements[0]).toMatchObject({ type: 'audio', name: 'Tone', assetId: 'audio-fixture', startTime: 0, duration: 240_000, muted: false });
  });
});

describe('editor-audio-cached seed (E5-T03b)', () => {
  it('stores the summary of audio-fixture: 100 × 128 then 100 × 0', () => {
    const w = LIVE_SEEDS['editor-audio-cached']!.editorWaveforms!['audio-fixture']!;
    expect(w.peaks).toHaveLength(200);
    expect(w.peaks.slice(0, 100).every((p) => p === 128)).toBe(true);
    expect(w.peaks.slice(100).every((p) => p === 0)).toBe(true);
    expect(LIVE_SEEDS['editor-audio']!.editorWaveforms).toBeUndefined();
  });
});

describe('editor-captions seed (E8-T01d)', () => {
  it('is editor-film with only the Small model ready', () => {
    expect(LIVE_SEEDS['editor-captions']!.transcribeModels).toEqual({ 'whisper-small': 'ready' });
    expect(LIVE_SEEDS['editor-captions']!.editorAssembled).toEqual(LIVE_SEEDS['editor-film']!.editorAssembled);
    expect(LIVE_SEEDS['editor-film']!.transcribeModels).toBeUndefined();
  });
});

describe('editor-captioned seed (E8-T02b)', () => {
  const project = EditorProjectSchema.parse(LIVE_SEEDS['editor-captioned']!.editorAssembled);
  it('is editor-film plus a "Captions" overlay track with two caption text elements', () => {
    expect(project.tracks.main.elements).toEqual(EditorProjectSchema.parse(LIVE_SEEDS['editor-film']!.editorAssembled).tracks.main.elements);
    expect(project.tracks.overlay.map((t) => t.name)).toEqual(['Captions']);
    const els = project.tracks.overlay[0]!.elements;
    expect(els.map((e) => [e.id, e.type === 'text' ? e.content : null])).toEqual([['caption-1', 'Hello there,'], ['caption-2', 'welcome to the film.']]);
    expect(els[0]!.startTime).toBeLessThan(els[1]!.startTime);
    expect(els[0]!.startTime + els[0]!.duration).toBe(els[1]!.startTime);
  });
});
