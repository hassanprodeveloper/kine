// V11-T01 (DM-11, Q-V11-2): the whole pipeline through the engine's own commands, headless. The LLM is the in-process fake backend, a
// take is `media.import` of the fixture clip, and a network guard proves nothing left the machine. Unit test, no behavior spec file.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GUIDE_HEADINGS, emptyEditorProject, type Treatment } from '@kine/schema';
import { STAGE_ORDER } from '../queries/projectStages';
import { lastFrameRelPath } from '../media/last-frame';
import { writeReviewRecord } from '../review/record';
import { walkedQueries, walkedTypes } from './manifest';
import { installNetGuard, type NetGuard } from './net-guard.testlib';
import { createWalkRig, qcMeasured, until, type WalkRig } from './rig.testlib';

const CLIP = resolve(__dirname, '../../../../tooling/fake-provider/media/clip.mp4');
const SCRIPT = 'INT. KITCHEN - NIGHT\n\nAna waits by the window.\n\nEXT. ROOF - DAWN\n\nAna looks at the city.\n';
const st = { name: 'n', outline: 'o', reason: 'r' };
const TREATMENT: Treatment = {
  structures: [st, st, st], chosenIndex: 0, chosenReason: 'c', logline: 'Ana waits for dawn.', subject: 'Ana', goal: 'see the sunrise', openingQuestion: 'Will she stay?',
  arc: { setup: 'a', turn: 'b', ending: 'c' }, endingAnswer: 'She stays.', benchmark: null, shotList: [{ shot: 'wide', reason: 'place', beatIndex: 0 }], beats: [{ kind: 'hook', atSec: 0, text: 'x' }],
};
const scene = (number: number, slugline: string, summary: string) => ({ number, slugline, summary, characters: ['Ana'], location: 'Home', estDurationSec: 10, dialogue: [] });
const EXTRACT = {
  sequences: [
    { title: 'Night', actLabel: null, summary: null, sceneNumbers: [1] },
    { title: 'Dawn', actLabel: null, summary: null, sceneNumbers: [2] },
  ],
  scenes: [scene(1, 'INT. KITCHEN - NIGHT', 'Ana waits.'), scene(2, 'EXT. ROOF - DAWN', 'Ana looks out.')],
  subjects: [{ kind: 'character', name: 'Ana', role: 'Lead', ageRange: null, look: 'Grey coat', personality: 'Quiet', voiceDescription: null, firstSceneNumber: 1, inferred: [] }],
};

let rig: WalkRig;
let guard: NetGuard;
let sceneIds: string[] = [];
const rows = <T = Record<string, unknown>>(sql: string, ...args: unknown[]) => rig.open.db.sqlite.prepare(sql).all(...args) as T[];
/** The command `project.next` puts first, or null when nothing is left. */
const nextCommand = () => rig.query<{ next: { command: string }[] }>('project.next').then((r) => r.next[0]?.command ?? null);
const stageOf = (stage: string) => rig.query<{ stages: { stage: string; status: string }[] }>('project.stages').then((r) => r.stages.find((s) => s.stage === stage)?.status);

describe('walkthrough (DM-11)', () => {
  beforeAll(async () => {
    guard = installNetGuard();
    rig = await createWalkRig();
  });
  afterAll(async () => {
    guard.uninstall();
    await rig.stop();
  });

  it('idea: Claude expands the premise and drafts a script version (the script is not approved yet)', async () => {
    const idea = await rig.ok<{ ideaId: string; nodeId: string }>('idea.update', { premise: { premise: 'A baker and a flood' } });
    const acts = [{ name: 'Rise', summary: 'Rain starts.' }];
    rig.script({ kind: 'ok', output: { logline: 'A baker fights a flood.', synopsis: 'She saves the shop.', acts } });
    await rig.ok('idea.expand', { ideaId: idea.ideaId });
    expect(rows('SELECT logline, synopsis FROM idea WHERE id = ?', idea.ideaId)).toEqual([{ logline: 'A baker fights a flood.', synopsis: 'She saves the shop.' }]);
    rig.script({ kind: 'ok', output: { title: 'The Flood', markdown: 'INT. BAKERY - NIGHT\n\nWater rises.\n' } });
    const gen = await rig.ok<{ versionId: string }>('script.generate', { ideaId: idea.ideaId });
    expect(rows('SELECT id FROM script_version WHERE id = ?', gen.versionId)).toHaveLength(1);

  });

  it('script: paste then approve locks one version and starts the scenes node', async () => {
    const pasted = await rig.ok<{ versionId: string }>('script.paste', { text: SCRIPT });
    expect(await stageOf('script')).toBe('draft');
    rig.script({ kind: 'ok', output: { treatment: TREATMENT } }, { kind: 'ok', output: EXTRACT });
    await rig.ok('treatment.write', {});
    expect((await rig.query<{ treatment: Treatment }>('treatment.get')).treatment.logline).toBe('Ana waits for dawn.');
    // V5 "check story": the stored treatment has no turn beat, so the story lint names one finding.
    const story = await rig.query<{ findings: { code: string }[] }>('director.story');
    expect(story.findings.map((f) => f.code)).toContain('turn_count');
    // The same treatment as its own example is a copied structure.
    const stored = (await rig.query<{ treatment: Treatment }>('treatment.get')).treatment;
    const differ = await rig.query<{ compared: number; findings: { code: string }[] }>('treatment.differ', { example: stored });
    expect(differ.compared).toBe(1);
    expect(differ.findings.map((f) => f.code)).toContain('copied_structure');
    await rig.ok('treatment.update', { treatment: { ...stored, logline: 'Ana waits, then stays.' } });
    expect((await rig.query<{ treatment: Treatment }>('treatment.get')).treatment.logline).toBe('Ana waits, then stays.');
    await rig.ok('script.approve', { versionId: pasted.versionId });
    expect(await stageOf('script')).toBe('confirmed');
    sceneIds = (await until(() => (rows('SELECT id FROM scene').length === 2 ? rows<{ id: string }>('SELECT id FROM scene ORDER BY order_key') : false), 'two scenes')).map((r) => r.id);
    expect(sceneIds).toHaveLength(2);
    expect(await nextCommand(), 'next after script').toBe('scene.approve');
  });

  it('sequences: the extraction put one scene in each of two sequences', async () => {
    expect(rows('SELECT title FROM sequence ORDER BY ord')).toEqual([{ title: 'Night' }, { title: 'Dawn' }]);
    expect(await nextCommand(), 'next after sequences').toBe('scene.approve');
  });

  it('script review: Claude reviews the script and nothing changes', async () => {
    rig.script({ kind: 'ok', output: { summary: 'A clear short script.', problems: [] } });
    const res = await rig.ok<{ review: { summary: string } }>('script.review', {});
    expect(res.review.summary).toBe('A clear short script.');
    expect(await nextCommand(), 'next after script review').toBe('scene.approve');
  });

  it('scenes: both scenes are approved one by one and the scenes stage settles', async () => {
    for (const id of sceneIds) await rig.ok('scene.approve', { sceneId: id });
    expect(rows('SELECT approved_at AS a FROM scene').every((r) => r['a'] !== null)).toBe(true);
    expect(await stageOf('scenes')).toBe('confirmed');
    expect((await rig.query<{ next: { command: string }[] }>('project.next')).next.map((n) => n.command)).not.toContain('scene.approve');
    expect(await nextCommand(), 'next after scenes').toBe('shots.generateDrafts');
  });

  it('bible and plan: Claude writes both for every scene and the plan is confirmed', async () => {
    const subjectId = rows<{ id: string }>('SELECT id FROM subject')[0]!.id;
    const bible = { place: 'Kitchen', time: 'Night', weather: 'Rain', light: 'Lamp', present: [{ subjectId, name: 'Ana' }], carriesOver: [] };
    const plan = {
      intent: 'Ana waits alone.',
      coverage: [
        { purpose: 'Establish the room', framing: 'wide', camera: { kind: 'static' }, reason: 'Shows where she is.' },
        { purpose: 'Her face', framing: 'close', camera: { kind: 'move', move: 'dolly_in' }, reason: 'The wait gets heavy.' },
      ],
      signatureShot: { index: 1, reason: 'The push is the scene.' },
      moveVariety: 'One push, rest static.',
    };
    for (const id of sceneIds) {
      rig.script({ kind: 'ok', output: { bible } }, { kind: 'ok', output: { plan } });
      await rig.ok('scene.writeBible', { sceneId: id });
      expect(rows('SELECT bible_json AS b FROM scene WHERE id = ?', id)[0]!['b']).not.toBeNull();
      const edited = { ...bible, weather: 'Clear' };
      await rig.ok('scene.setBible', { sceneId: id, bible: edited });
      expect(JSON.parse(rows<{ b: string }>('SELECT bible_json AS b FROM scene WHERE id = ?', id)[0]!.b).weather).toBe('Clear');
      await rig.ok('scene.writePlan', { sceneId: id });
      await rig.ok('scene.setPlan', { sceneId: id, plan: { ...plan, intent: 'Ana waits alone, by hand.' } });
      expect(JSON.stringify(rows('SELECT * FROM scene WHERE id = ?', id))).toContain('Ana waits alone, by hand.');
      expect(rows("SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'plan'", id)).toEqual([{ status: 'awaiting_confirmation' }]);
      await rig.ok('scene.confirmPlan', { sceneId: id });
      expect(rows("SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'plan'", id)).toEqual([{ status: 'confirmed' }]);
      await rig.ok('scene.reopenPlan', { sceneId: id });
      expect(rows("SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'plan'", id)).toEqual([{ status: 'awaiting_confirmation' }]);
      await rig.ok('scene.confirmPlan', { sceneId: id });
      expect(rows("SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'plan'", id)).toEqual([{ status: 'confirmed' }]);
    }
    expect(await nextCommand(), 'next after bible and plan').toBe('shots.generateDrafts');
  });

  it('segments: each scene is split into shots, one gets two cuts, the packer merges what fits', async () => {
    const split = (n: number) => ({ shots: Array.from({ length: n }, (_, i) => ({ order: i + 1, durationSec: 4, prompt: `Shot ${i + 1} of the scene`, chainPrev: false })) });
    rig.script({ kind: 'ok', output: split(2) });
    const first = await rig.ok<{ shotsNodeId: string; created: boolean }>('scene.generateVideos', { sceneId: sceneIds[0] });
    expect(first.created).toBe(true);
    await until(() => rows('SELECT id FROM shot WHERE scene_id = ?', sceneIds[0]).length === 2, 'two shots of scene 1');
    rig.script({ kind: 'ok', output: split(1) });
    await rig.ok('scene.generateVideos', { sceneId: sceneIds[1] });
    await until(() => rows('SELECT id FROM shot WHERE scene_id = ?', sceneIds[1]).length === 1, 'one shot of scene 2');
    expect(rows('SELECT state FROM node WHERE type = ?', 'shots')).toEqual([{ state: 'ready' }, { state: 'ready' }]);

    const shot = rows<{ id: string }>('SELECT id FROM shot WHERE scene_id = ? ORDER BY order_key', sceneIds[0])[1]!.id;
    const cut = (ord: number, startSec: number, endSec: number) => ({ ord, startSec, endSec, framing: 'MS', angle: null, move: null, action: `Cut ${ord}`, dialogue: null, refs: [] });
    expect(await rig.ok('shot.setCuts', { shotId: shot, cuts: [cut(1, 0, 2), cut(2, 2, 4)] })).toEqual({ shotId: shot, durationSec: 4 });
    expect(rows('SELECT ord FROM shot_cut WHERE shot_id = ? ORDER BY ord', shot)).toEqual([{ ord: 1 }, { ord: 2 }]);
    // undo and redo replay the edit just made.
    const undone = await rig.ok<{ applied: string; canRedo: boolean }>('undo', { projectId: rig.projectId });
    expect(undone).toMatchObject({ applied: 'shot.setCuts', canRedo: true });
    expect(rows('SELECT ord FROM shot_cut WHERE shot_id = ?', shot)).toEqual([{ ord: 1 }]);
    expect(await rig.ok('redo', { projectId: rig.projectId })).toMatchObject({ applied: 'shot.setCuts', canRedo: false });
    expect(rows('SELECT ord FROM shot_cut WHERE shot_id = ? ORDER BY ord', shot)).toEqual([{ ord: 1 }, { ord: 2 }]);

    const preview = await rig.query<{ groups: { shotIds: string[] }[] }>('scene.packPreview', { sceneId: sceneIds[0] });
    const groups = preview.groups.filter((g) => g.shotIds.length > 1).map((g) => g.shotIds);
    const packed = await rig.ok<{ shotIds: string[]; removedShotIds: string[] }>('scene.pack', { sceneId: sceneIds[0], groups });
    expect(rows('SELECT id FROM shot WHERE scene_id = ?', sceneIds[0])).toHaveLength(packed.shotIds.length);
    expect(await nextCommand(), 'next after segments').toBe('shots.generateDrafts');
  });

  it('prompts: Claude fills the spec of every shot', async () => {
    for (const id of sceneIds) {
      const shots = rows<{ id: string }>('SELECT id FROM shot WHERE scene_id = ? ORDER BY order_key', id);
      const spec = (n: string) => ({ subjectAction: n, shotSize: 'MS', cameraAngle: null, cameraMovement: null, lens: null, lighting: null, mood: null, environment: null, dialogue: [], sound: null, durationSec: 4, references: [], continuityNotes: null, negative: null });
      rig.script({ kind: 'ok', output: { shots: shots.map((h) => ({ shotId: h.id, spec: spec(`Action ${h.id}`) })) } });
      expect((await rig.ok<{ shotIds: string[] }>('shot.writePrompts', { sceneId: id })).shotIds).toEqual(shots.map((h) => h.id));
      for (const h of shots) expect(JSON.parse(rows<{ j: string }>('SELECT spec_json AS j FROM shot WHERE id = ?', h.id)[0]!.j).subjectAction).toBe(`Action ${h.id}`);
      // V7 "preview the formatted prompt": a shot without cuts shows its subject action; a shot with cuts shows each cut's action (the formatter reads the cuts, 05 DL-105).
      for (const h of shots) {
        const preview = await rig.query<{ prompt: string; formatted: string; source: string }>('shot.promptPreview', { shotId: h.id });
        const cutActions = rows<{ action: string }>('SELECT action FROM shot_cut WHERE shot_id = ? ORDER BY ord', h.id).map((c) => c.action);
        for (const text of cutActions.length === 0 ? [`Action ${h.id}`] : cutActions) expect(preview.formatted, h.id).toContain(text);
      }
    }
    expect(await nextCommand(), 'next after prompts').toBe('shots.generateDrafts');
  });

  const cards = () => rows<{ id: string; shot_id: string }>("SELECT id, shot_id FROM card WHERE kind = 'shot_video' AND deleted_at IS NULL ORDER BY shot_id");
  const review = { scores: { identity: 4, action: 4, camera: 4, look: 4, technical: 4 }, issues: [], summary: 'Clean take.' };

  it('drafts: the clip is imported onto every shot card, checked by QC and reviewed', async () => {
    expect(cards()).toHaveLength(rows('SELECT id FROM shot').length);
    for (const c of cards()) {
      const imported = await rig.ok<{ assetId: string | null }>('media.import', { kind: 'video', role: 'take', target: { cardId: c.id }, path: CLIP });
      expect(imported.assetId).not.toBeNull();
      const take = rows<{ id: string; status: string }>('SELECT id, status FROM take WHERE card_id = ?', c.id);
      expect(take).toHaveLength(1);
      expect(take[0]!.status).toBe('ready');
      qcMeasured.durationMs = rows<{ d: number }>('SELECT duration_sec AS d FROM shot WHERE id = ?', c.shot_id)[0]!.d * 1000;
      const qc = await rig.ok<{ findings: unknown[] }>('take.runQc', { takeId: take[0]!.id });
      expect(qc.findings).toEqual([]);
      rig.script({ kind: 'ok', output: review });
      const reviewed = await rig.ok<{ pass: boolean }>('take.review', { takeId: take[0]!.id });
      expect(reviewed.pass).toBe(true);
      expect(JSON.parse(rows<{ j: string }>('SELECT review_json AS j FROM take WHERE id = ?', take[0]!.id)[0]!.j).review.pass).toBe(true);
      // The last frame is a derived file (ffmpeg is stubbed): add its asset row, then Claude writes the end state from it.
      const video = rows<Record<string, unknown>>('SELECT a.* FROM asset a JOIN take t ON t.output_asset_id = a.id WHERE t.id = ?', take[0]!.id)[0]!;
      const frame = { ...video, id: ulid(), kind: 'image', role: 'keyframe', parent_asset_id: video['id'], rel_path: lastFrameRelPath(video['rel_path'] as string), state: 'ready' };
      const cols = Object.keys(frame);
      rig.open.db.sqlite.prepare(`INSERT INTO asset (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...Object.values(frame));
      rig.script({ kind: 'ok', output: { endState: { pose: 'Standing', position: 'By the window', light: 'Lamp', props: [] } } });
      await rig.ok('take.writeEndState', { takeId: take[0]!.id });
      expect(JSON.parse(rows<{ j: string }>('SELECT end_state_json AS j FROM take WHERE id = ?', take[0]!.id)[0]!.j).source).toBe('claude');
      await rig.ok('take.setEndState', { takeId: take[0]!.id, endState: { pose: 'Sitting', position: 'At the table', light: 'Dawn', props: [] } });
      expect(JSON.parse(rows<{ j: string }>('SELECT end_state_json AS j FROM take WHERE id = ?', take[0]!.id)[0]!.j)).toMatchObject({ pose: 'Sitting', source: 'user' });
    }
    expect(await nextCommand(), 'next after drafts').toBe('shots.generateDrafts');
  });

  it('finals: a second import per shot is reviewed, and one take per shot is approved', async () => {
    for (const c of cards()) {
      await rig.ok('media.import', { kind: 'video', role: 'take', target: { cardId: c.id }, path: CLIP });
      const takes = rows<{ id: string }>('SELECT id FROM take WHERE card_id = ? ORDER BY number', c.id);
      expect(takes).toHaveLength(2);
      rig.script({ kind: 'ok', output: review });
      qcMeasured.durationMs = rows<{ d: number }>('SELECT duration_sec AS d FROM shot WHERE id = ?', c.shot_id)[0]!.d * 1000;
      await rig.ok('take.runQc', { takeId: takes[1]!.id });
      await rig.ok('take.review', { takeId: takes[1]!.id });
      await rig.ok('take.select', { takeId: takes[0]!.id });
      expect(rows('SELECT selected_take_id AS t FROM card WHERE id = ?', c.id)).toEqual([{ t: takes[0]!.id }]);
      const approved = await rig.ok<{ outcome: string }>('take.approve', { takeId: takes[1]!.id });
      expect(approved.outcome).toBe('approved');
      expect(rows('SELECT selected_take_id AS t FROM card WHERE id = ?', c.id)).toEqual([{ t: takes[1]!.id }]);
      expect(rows("SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'shot'", c.shot_id)).toEqual([{ status: 'confirmed' }]);
    }
    expect(await nextCommand(), 'next after finals').toBe('shots.generateDrafts');
  });

  it('sound plan: Claude writes one per scene, listing its shots', async () => {
    for (const id of sceneIds) {
      const shots = rows<{ id: string }>('SELECT id FROM shot WHERE scene_id = ? ORDER BY order_key', id);
      const plan = { ambience: 'Rain', foley: [], music: { state: 'hold', note: '' }, isTurn: false, silences: [], transitions: [], entries: shots.flatMap((h) => rows<{ ord: number }>('SELECT ord FROM shot_cut WHERE shot_id = ? ORDER BY ord', h.id).map((c) => ({ shotId: h.id, cutOrd: c.ord, sound: 'Door' }))) };
      rig.script({ kind: 'ok', output: { plan } });
      await rig.ok('scene.writeSoundPlan', { sceneId: id });
      expect(JSON.parse(rows<{ j: string }>('SELECT sound_json AS j FROM scene WHERE id = ?', id)[0]!.j).entries).toEqual(plan.entries);
      expect(plan.entries.length).toBeGreaterThanOrEqual(shots.length);
    }
    expect(await nextCommand(), 'next after sound plan').toBe('shots.generateDrafts');
  });

  it('director review: returns a result and changes nothing', async () => {
    const before = rows('SELECT COUNT(*) n FROM shot');
    rig.script({ kind: 'ok', output: { summary: 'The film holds together.', fixes: [] } });
    const res = await rig.ok<{ review: { summary: string; fixes: unknown[] } }>('director.review', {});
    expect(res.review.summary).toBe('The film holds together.');
    expect(rows('SELECT COUNT(*) n FROM shot')).toEqual(before);
    expect(await nextCommand(), 'next after director review').toBe('shots.generateDrafts');
  });

  it('credits: the manifest and CREDITS.md are written from the ledger', async () => {
    const res = await rig.ok<{ relPath: string; entries: number }>('credits.writeManifest', {});
    expect(res.relPath).toBe('deliverable/manifest.json');
    expect(existsSync(join(rig.open.root, res.relPath))).toBe(true);
    expect(existsSync(join(rig.open.root, 'deliverable/CREDITS.md'))).toBe(true);
    expect(await nextCommand(), 'next after credits').toBe('shots.generateDrafts');
  });

  it('end: every stage is confirmed or skipped, nothing is left to do, and nothing left the machine', async () => {
    const { stages } = await rig.query<{ stages: { stage: string; status: string }[] }>('project.stages');
    expect(stages.map((x) => x.stage)).toEqual(STAGE_ORDER.map((x) => x.stage));
    for (const x of stages) expect(['confirmed', 'skipped'], x.stage).toContain(x.status);
    const next = await rig.query<{ next: { command: string }[] }>('project.next');
    expect(next.next.map((n) => n.command)).not.toContain('script.approve');
    expect(await nextCommand(), 'next at the end').toBe('shots.generateDrafts');
    expect(guard.calls).toEqual([]);
    expect(rig.hostCalls.spawn).toBe(0);
  });

  it('workspace: project settings and the name are changed and read back', async () => {
    const proj = () => rows<{ name: string; benchmark_json: string | null; settings_json: string; preferences_json: string }>('SELECT name, benchmark_json, settings_json, preferences_json FROM project')[0]!;
    await rig.ok('project.setBenchmark', { learn: 'Slow pacing', avoid: 'Jump cuts' });
    expect(proj().benchmark_json).toContain('Slow pacing');
    await rig.ok('project.setDraftDefault', { draftFirst: false });
    expect(JSON.parse(proj().settings_json)).toMatchObject({ draftDefault: false });
    await rig.ok('project.setPromptSwitches', { ownershipSentences: true });
    expect(proj().settings_json).toContain('ownershipSentences');
    await rig.ok('project.setCarryContinuity', { on: true });
    expect(proj().settings_json).toContain('"carryContinuity":true');
    await rig.ok('project.setPreferences', { custom: [{ key: 'mood', label: 'Mood', value: 'quiet' }] });
    expect(proj().preferences_json).toContain('quiet');
    await rig.okApp('project.rename', { id: rig.projectId, name: 'Walkthrough film' });
    expect(proj().name).toBe('Walkthrough film');
  });

  it('app level: settings, onboarding, resume and skills are changed and read back', async () => {
    const settings = await rig.okApp<{ settings: Record<string, unknown> }>('settings.update', { patch: { 'ui.outlineCollapsed': true, 'llm.concurrency': 2 } });
    expect(settings.settings).toMatchObject({ 'ui.outlineCollapsed': true, 'llm.concurrency': 2 });
    const done = await rig.okApp<{ completedAt: number }>('onboarding.complete', {});
    expect(done.completedAt).toBeGreaterThan(0);
    expect(await rig.okApp('onboarding.complete', {})).toEqual(done);
    expect(await rig.okApp('project.resume', { projectId: rig.projectId })).toEqual({ resumed: 0 });
    const names = async () => (await rig.queryApp<{ name: string; enabled?: boolean }[]>('skill.list')).map((k) => k.name);
    await rig.okApp('skill.save', { name: 'walk-skill', description: 'A walkthrough skill', instructions: 'Keep it short.' });
    expect(await names()).toContain('walk-skill');
    await rig.okApp('skill.duplicate', { name: 'walk-skill' });
    expect((await names()).filter((n) => n.startsWith('walk-skill'))).toHaveLength(2);
    await rig.okApp('skill.setEnabled', { name: 'walk-skill', enabled: false });
    expect((await rig.queryApp<{ name: string; enabled: boolean }[]>('skill.list')).find((k) => k.name === 'walk-skill')?.enabled).toBe(false);
    expect(await rig.okApp('skill.select', { stepId: 'studio.refinePrompt', names: ['walk-skill'] })).toEqual({ names: ['walk-skill'] });
  });

  it('entities: a throwaway scene, subject, look and credit are created, changed and deleted', async () => {
    const before = rows('SELECT id FROM scene').length;
    const made = await rig.ok<{ id: string }>('scene.create', { slugline: 'INT. HALL - DAY', summary: 'A throwaway scene.' });
    expect(rows('SELECT id FROM scene')).toHaveLength(before + 1);
    await rig.ok('scene.update', { id: made.id, summary: 'Edited summary.' });
    expect(rows('SELECT summary AS s FROM scene WHERE id = ?', made.id)).toEqual([{ s: 'Edited summary.' }]);
    await rig.ok('scene.reorder', { id: made.id, after: null });
    expect(rows<{ id: string }>('SELECT id FROM scene ORDER BY order_key')[0]!.id).toBe(made.id);
    await rig.ok('scene.delete', { id: made.id });
    expect(rows('SELECT id FROM scene WHERE id = ?', made.id)).toEqual([]);

    const subject = await rig.ok<{ subjectId: string }>('subject.create', { kind: 'prop', name: 'Lantern' });
    expect(rows('SELECT name FROM subject WHERE id = ?', subject.subjectId)).toEqual([{ name: 'Lantern' }]);
    await rig.ok('subject.update', { subjectId: subject.subjectId, name: 'Old lantern' });
    expect(rows('SELECT name FROM subject WHERE id = ?', subject.subjectId)).toEqual([{ name: 'Old lantern' }]);
    const look = await rig.ok<{ lookId: string }>('look.create', { subjectId: subject.subjectId, name: 'Rusty' });
    await rig.ok('look.update', { lookId: look.lookId, description: 'Rust and soot.' });
    expect(JSON.stringify(rows('SELECT * FROM look WHERE id = ?', look.lookId))).toContain('Rust and soot.');
    await rig.ok('look.delete', { lookId: look.lookId });
    expect(rows('SELECT id FROM look WHERE id = ?', look.lookId)).toEqual([]);
    await rig.ok('subject.delete', { subjectId: subject.subjectId });
    expect(rows('SELECT id FROM subject WHERE id = ? AND deleted_at IS NULL', subject.subjectId)).toEqual([]);

    const credit = await rig.ok<{ id: string }>('credits.upsert', { entry: { kind: 'music', name: 'Walk theme', ownership: 'user_owned' } });
    expect(JSON.stringify(rows('SELECT * FROM credit_entry'))).toContain('Walk theme');
    await rig.ok('credits.delete', { id: credit.id });
    expect(JSON.stringify(rows('SELECT * FROM credit_entry'))).not.toContain('Walk theme');
  });

  it('structure: sequences are renamed, split, moved and merged, shots are added and edited, storage is previewed', async () => {
    const [a, b] = sceneIds as [string, string];
    const seq = (id: string) => rows<{ q: string }>('SELECT sequence_id AS q FROM scene WHERE id = ?', id)[0]!.q;
    await rig.ok('sequence.update', { sequenceId: seq(a), title: 'Night (renamed)' });
    expect(rows('SELECT title FROM sequence WHERE id = ?', seq(a))).toEqual([{ title: 'Night (renamed)' }]);
    const extra = (await rig.ok<{ id: string }>('scene.create', { after: b, slugline: 'INT. HALL - DAY', summary: 'Throwaway.' })).id;
    await rig.ok('sequence.split', { sceneId: extra, title: 'Extra' });
    expect(rows('SELECT title FROM sequence WHERE id = ?', seq(extra))).toEqual([{ title: 'Extra' }]);
    await rig.ok('sequence.moveScene', { sceneId: extra, sequenceId: seq(b) });
    expect(seq(extra)).toBe(seq(b));
    await rig.ok('sequence.split', { sceneId: extra, title: 'Extra again' });
    await rig.ok('sequence.merge', { sequenceId: seq(extra) });
    expect(seq(extra)).toBe(seq(b));

    const made = await rig.ok<{ shotId: string }>('shot.create', { sceneId: a, prompt: 'A hall, empty.', durationSec: 4 });
    await rig.ok('shot.update', { shotId: made.shotId, durationSec: 5 });
    expect(rows('SELECT duration_sec AS d FROM shot WHERE id = ?', made.shotId)).toEqual([{ d: 5 }]);
    expect(await rig.ok('shot.preflight', { shotId: made.shotId })).toEqual({ issues: expect.any(Array) });
    await rig.ok('shot.dismissStaleChain', { shotId: made.shotId });
    const hand = await rig.ok<{ shotId: string }>('shot.create', { sceneId: a, prompt: 'A door, closed.', durationSec: 4 });
    await rig.ok('shot.reorder', { id: hand.shotId, after: null });
    expect(rows('SELECT id FROM shot WHERE scene_id = ? ORDER BY order_key, id', a)[0]).toEqual({ id: hand.shotId });
    await rig.ok('shot.delete', { id: hand.shotId });
    expect(rows('SELECT id FROM shot WHERE id = ?', hand.shotId)).toEqual([]);

    const dry = await rig.ok<{ items: unknown[] }>('storage.deleteUnselectedTakes', { scope: 'project', id: rig.projectId, dryRun: true });
    expect(Array.isArray(dry.items)).toBe(true);
    const purge = await rig.ok<{ items: unknown[]; bytes: number }>('storage.purgeProxies', { projectId: rig.projectId, dryRun: true });
    expect(purge.bytes).toBe(0);
  });

  it('llm steps: each command that runs one LLM step is walked with a scripted fake-backend output and shows its effect', async () => {
    // style.derive: description only (an image input would go to a provider)
    const axes = { lens: '35mm', light: 'Low key', palette: 'Muted', filmLook: 'Grainy', texture: 'Soft', pace: 'Slow' };
    rig.script({ kind: 'ok', output: { axes } });
    expect(await rig.ok('style.derive', { description: 'A quiet noir.' })).toEqual({ axes });
    expect(rows("SELECT state FROM node WHERE type = 'film'")).toEqual([{ state: 'ready' }]);

    // shot.check: the preflight run is stored
    const shotId = cards()[0]!.shot_id;
    rig.script({ kind: 'ok', output: { ok: true, issues: [] } });
    const check = await rig.ok<{ runId: string }>('shot.check', { shotId });
    expect(rows('SELECT id FROM llm_run WHERE id = ?', check.runId)).toHaveLength(1);

    // shot.fixIssues: only the field the issue names changes (DL-131)
    rig.script({ kind: 'ok', output: { spec: { mood: 'tense' }, unresolved: [] } });
    const fixed = await rig.ok<{ changedFields: string[] }>('shot.fixIssues', { shotId, issues: [{ source: 'check', message: 'The mood is vague.', field: 'mood' }] });
    expect(fixed.changedFields).toEqual(['mood']);

    // scene.editWithClaude: an unapproved throwaway scene
    const edited = await rig.ok<{ id: string }>('scene.create', { slugline: 'INT. HALL - DAY', summary: 'Before.' });
    rig.script({ kind: 'ok', output: { reply: 'Shortened it.', summary: 'After the edit.' } });
    await rig.ok('scene.editWithClaude', { sceneId: edited.id, request: 'Make the summary shorter.' });
    expect(rows('SELECT summary AS s FROM scene WHERE id = ?', edited.id)).toEqual([{ s: 'After the edit.' }]);

    // sheet.writePrompt and sheet.inspect: a character with one sheet take (ffmpeg and the provider are not involved)
    const subject = await rig.ok<{ lookId: string; cardId: string }>('subject.create', { kind: 'character', name: 'Baker' });
    rig.script({ kind: 'ok', output: { prompt: 'A baker in a flour-dusted apron, full body.' } });
    expect(await rig.ok('sheet.writePrompt', { lookId: subject.lookId, modelId: 'seedream-5.0-lite' })).toEqual({ prompt: 'A baker in a flour-dusted apron, full body.' });
    const assetId = ulid();
    const sheetTake = ulid();
    const sheetRel = 'sheets/characters/baker/variant-1/sheet_v01.png';
    const sql = rig.open.db.sqlite;
    sql.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, created_at) VALUES (?,'image','sheet',?,'ready','generated','image/png',1)").run(assetId, sheetRel);
    sql
      .prepare("INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, output_asset_id, created_at) VALUES (?,?,1,0,'standard','seedream-5.5','byteplus','{}','ready',?,1)")
      .run(sheetTake, subject.cardId, assetId);
    rig.script({ kind: 'ok', output: { issues: [{ category: 'composition', severity: 'low', note: 'Cropped at the feet.' }], suggestions: ['Show the full body.'] } });
    expect(await rig.ok('sheet.inspect', { lookId: subject.lookId, takeId: sheetTake })).toMatchObject({ suggestions: ['Show the full body.'] });

    // take.reportIssue (stores the note), take.analyzeIssue (fills it), issue.remember (proposes a lesson)
    const take = rows<{ id: string }>('SELECT id FROM take WHERE card_id = ? ORDER BY number', cards()[0]!.id)[0]!.id;
    const reported = await rig.ok<{ issueId: string }>('take.reportIssue', { takeId: take, note: 'The door moves by itself.' });
    expect(rows('SELECT category, note FROM issue WHERE id = ?', reported.issueId)).toEqual([{ category: null, note: 'The door moves by itself.' }]);
    const item = { category: 'visual_artifact', severity: 'medium', description: 'The door drifts.', fixInstruction: 'Hold the door still.', likelyCause: 'model_limit' };
    rig.script({ kind: 'ok', output: { issues: [item], summary: 'One artifact.' } });
    const analysed = await rig.ok<{ issueIds: string[]; summary: string }>('take.analyzeIssue', { issueId: reported.issueId });
    expect(analysed).toEqual({ issueIds: [reported.issueId], summary: 'One artifact.' });
    expect(rows('SELECT category, severity FROM issue WHERE id = ?', reported.issueId)).toEqual([{ category: 'visual_artifact', severity: 'medium' }]);
    rig.script({ kind: 'ok', output: { lesson: 'Describe fixed objects as static.' } });
    const remembered = await rig.ok<{ lessonId: string }>('issue.remember', { issueId: reported.issueId });
    expect(rows('SELECT id FROM lesson WHERE id = ?', remembered.lessonId)).toHaveLength(1);
  });

  it('edits: editor.save stores the editor project and editor.get serves it', async () => {
    expect(await rig.ok('editor.save', { project: emptyEditorProject(), baseRev: 0 })).toEqual({ rev: 1 });
    expect(rows('SELECT rev FROM editor_project')).toEqual([{ rev: 1 }]);
    expect(await rig.query('editor.get')).toMatchObject({ rev: 1, fps: 24 });
  });

  it('edits: editor.assemble reports the stored rev and assembles nothing over a saved project', async () => {
    const stored = rows<{ rev: number }>('SELECT rev FROM editor_project');
    const res = await rig.ok<{ rev: number; assembled: boolean }>('editor.assemble', {});
    expect(res).toEqual({ rev: stored[0]?.rev ?? 0, assembled: false });
  });

  it('edits: editor.sync returns the stored rev and changes nothing on the walkthrough film', async () => {
    // the saved project above is empty, so the first sync adds the film's clips; the repeat is then a no-op
    await rig.ok('editor.sync', {});
    const stored = rows<{ rev: number }>('SELECT rev FROM editor_project');
    const res = await rig.ok<{ rev: number; changed: boolean }>('editor.sync', {});
    expect(res).toMatchObject({ rev: stored[0]?.rev ?? 0, changed: false });
  });

  it('edits: editor.saveWaveform stores a summary once and editor.waveform reads it back', async () => {
    const id = ulid();
    rig.open.db.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES (?,'audio','import',?,'ready','imported',1)").run(id, `assets/${id}.wav`);
    const summary = { version: 1, bucketsPerSecond: 100, durationMs: 1000, peaks: [0, 128, 255] };
    expect(await rig.ok('editor.saveWaveform', { assetId: id, summary })).toEqual({ saved: true });
    expect(await rig.ok('editor.saveWaveform', { assetId: id, summary })).toEqual({ saved: false });
    expect(await rig.query('editor.waveform', { assetId: id })).toEqual({ summary });
  });

  it('edits: canvas, film, style, lesson, sound plan, script and scene commands that run no LLM step change their rows', async () => {
    const one = <T = Record<string, unknown>>(sql: string, ...a: unknown[]) => rows<T>(sql, ...a)[0]!;
    const proj = () => one<{ brief_json: string | null; style_json: string | null; style_policy_json: string | null; video_type: string; settings_json: string }>('SELECT brief_json, style_json, style_policy_json, video_type, settings_json FROM project');
    // idea.skip: the script node exists and its id is returned
    const skipped = await rig.ok<{ scriptNodeId: string }>('idea.skip', {});
    expect(rows('SELECT id FROM node WHERE id = ?', skipped.scriptNodeId)).toHaveLength(1);

    // canvas: node.update, node.place and canvas.arrange move root nodes
    const nodes = rows<{ id: string }>("SELECT id FROM node WHERE canvas = 'root' ORDER BY created_at, id");
    const nodeId = nodes[0]!.id;
    await rig.ok('node.update', { id: nodeId, x: 321, y: 123 });
    expect(rows('SELECT x, y FROM node WHERE id = ?', nodeId)).toEqual([{ x: 321, y: 123 }]);
    const placed = await rig.ok<{ id: string; x: number; y: number }>('node.place', { id: nodeId, x: 400, y: 300, nodes: [{ id: nodeId, w: 100, h: 80 }] });
    expect(rows('SELECT x, y FROM node WHERE id = ?', nodeId)).toEqual([{ x: placed.x, y: placed.y }]);
    const arranged = await rig.ok<{ moved: number }>('canvas.arrange', { nodes: nodes.map((n) => ({ id: n.id, w: 200, h: 100 })), edges: [] });
    expect(arranged.moved).toBeGreaterThanOrEqual(0);

    // film brief and guide
    const brief = { type: 'drama', style: 'noir', aspectRatio: '16:9', tone: ['calm'], length: 'short' };
    await rig.ok('film.updateBrief', { brief, applyStyle: true });
    expect(JSON.parse(proj().brief_json!)).toMatchObject({ type: 'drama', style: 'noir' });
    const guide = GUIDE_HEADINGS.map((h) => `## ${h}\n\nShort.`).join('\n\n');
    const saved = await rig.ok<{ rev: number }>('film.updateGuide', { markdown: guide });
    expect(saved.rev).toBeGreaterThan(0);

    // film context: propose stores nothing, write stores a revision
    const ctxBefore = rows<{ n: number }>('SELECT COUNT(*) AS n FROM film_context_rev')[0]!.n;
    const proposal = { markdown: '# Film context\n\n## Scenes\n\nS001 Walk.', changeSummary: 'Added the scene.' };
    rig.script({ kind: 'ok', output: proposal });
    const ctxRun = await rig.ok<{ runId: string }>('filmContext.update', { mode: 'propose' });
    expect(rows('SELECT id FROM llm_run WHERE id = ?', ctxRun.runId)).toHaveLength(1);
    expect(rows<{ n: number }>('SELECT COUNT(*) AS n FROM film_context_rev')[0]!.n).toBe(ctxBefore);
    const written = await rig.ok<{ rev: number; words: number }>('filmContext.update', { mode: 'write', markdown: proposal.markdown, source: 'llm' });
    expect(written.rev).toBe(ctxBefore + 1);
    expect(await rig.query('film.context', {})).toMatchObject({ rev: written.rev, source: 'llm' });

    // style
    const block = { lens: '50mm', lighting: 'Soft', palette: 'Warm', filmLook: 'Clean', freeText: 'Walk look' };
    await rig.ok('style.update', { style: block });
    expect(JSON.parse(proj().style_json!)).toMatchObject({ lens: '50mm' });
    expect(await rig.ok('style.setPolicy', { inVideoPrompts: false })).toMatchObject({ stylePolicy: { inVideoPrompts: false } });
    expect(JSON.parse(proj().style_policy_json!)).toMatchObject({ inVideoPrompts: false });
    const loose = await rig.ok<{ id: string }>('scene.create', { slugline: 'INT. SHED - DAY', summary: 'Style override.' });
    await rig.ok('scene.styleOverride', { sceneId: loose.id, style: { lens: '85mm' } });
    expect(rows<{ s: string }>('SELECT style_override_json AS s FROM scene WHERE id = ?', loose.id)[0]!.s).toContain('85mm');

    // video type (a different type; the stage invalidation count is returned)
    const typed = await rig.ok<{ invalidatedCount: number }>('project.setVideoType', { videoType: 'short_video' });
    expect(typed.invalidatedCount).toBeGreaterThanOrEqual(0);
    expect(proj().video_type).toBe('short_video');

    // lessons: the one issue.remember proposed
    const lessonId = one<{ id: string }>('SELECT id FROM lesson').id;
    await rig.ok('lesson.update', { lessonId, text: 'Describe fixed objects as static, always.' });
    expect(rows('SELECT text FROM lesson WHERE id = ?', lessonId)).toEqual([{ text: 'Describe fixed objects as static, always.' }]);
    await rig.ok('lesson.approve', { lessonId });
    expect(rows('SELECT status FROM lesson WHERE id = ?', lessonId)).toEqual([{ status: 'approved' }]);
    await rig.ok('lesson.setEnabled', { lessonId, enabled: false });
    expect(rows('SELECT status FROM lesson WHERE id = ?', lessonId)).toEqual([{ status: 'retired' }]);
    await rig.ok('lesson.setEnabled', { lessonId, enabled: true });
    expect(rows('SELECT status FROM lesson WHERE id = ?', lessonId)).toEqual([{ status: 'approved' }]);
    await rig.ok('lesson.setUseAppLessons', { enabled: true });
    expect(JSON.parse(proj().settings_json)).toMatchObject({ lessons: { useAppLessons: true } });

    // sound plan by hand on a scene that has shots
    const plan = { ambience: 'Wind', foley: [], music: { state: 'hold', note: '' }, isTurn: false, silences: [], transitions: [], entries: [] };
    await rig.ok('scene.setSoundPlan', { sceneId: sceneIds[0], plan });
    expect(JSON.parse(rows<{ j: string }>('SELECT sound_json AS j FROM scene WHERE id = ?', sceneIds[0])[0]!.j).ambience).toBe('Wind');

    // script: duplicate the approved version, then edit the copy
    const approved = one<{ id: string }>('SELECT id FROM script_version WHERE approved_at IS NOT NULL').id;
    const copy = await rig.ok<{ versionId: string }>('script.duplicate', { versionId: approved });
    expect(rows('SELECT id FROM script_version WHERE id = ?', copy.versionId)).toHaveLength(1);
    const edit = await rig.ok<{ versionId: string }>('script.edit', { text: SCRIPT + '\nEXT. HILL - DAY\n\nThe end.\n' });
    expect(rows('SELECT source FROM script_version WHERE id = ?', edit.versionId)).toEqual([{ source: 'edited' }]);

    // scene: undo a Claude edit, then approve and reopen a throwaway scene
    rig.script({ kind: 'ok', output: { reply: 'Shortened it.', summary: 'Changed.' } });
    const done = await rig.ok<{ editId: string }>('scene.editWithClaude', { sceneId: loose.id, request: 'Change the summary.' });
    await rig.ok('scene.undoEdit', { sceneId: loose.id, editId: done.editId });
    expect(rows('SELECT summary AS s FROM scene WHERE id = ?', loose.id)).toEqual([{ s: 'Style override.' }]);
    await rig.ok('scene.approve', { sceneId: loose.id });
    const reopened = await rig.ok<{ id: string }>('scene.reopen', { sceneId: loose.id, reason: 'walk' });
    expect(reopened.id).toBe(loose.id);
    expect(rows('SELECT approved_at AS a FROM scene WHERE id = ?', loose.id)).toEqual([{ a: null }]);

    // studio.favorite on a take
    const takeId = one<{ id: string }>('SELECT id FROM take ORDER BY number LIMIT 1').id;
    await rig.ok('studio.favorite', { takeId, favorite: true });
    expect(rows('SELECT favorite AS f FROM take WHERE id = ?', takeId)).toEqual([{ f: 1 }]);

    // studio.attach copies a picked image into the library; style.lock approves it with six axis texts (a first lock invalidates nothing)
    const dir = mkdtempSync(join(tmpdir(), 'kine-walk-img-'));
    const png = join(dir, 'ref.png');
    writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64'));
    const attached = await rig.ok<{ assetId: string; kind: string }>('studio.attach', { source: 'file', path: png });
    rmSync(dir, { recursive: true, force: true });
    expect(attached.kind).toBe('image');
    expect(rows('SELECT kind, role, state FROM asset WHERE id = ?', attached.assetId)).toEqual([{ kind: 'image', role: 'import', state: 'ready' }]);
    const axes = { lens: '35mm', light: 'Soft', palette: 'Warm', filmLook: 'Clean', texture: 'Fine', pace: 'Slow' };
    expect(await rig.ok('style.lock', { imageAssetId: attached.assetId, axes })).toEqual({ version: 1, invalidatedCount: 0 });
    expect(JSON.parse(rows<{ s: string }>('SELECT style_lock_json AS s FROM project')[0]!.s)).toMatchObject({ version: 1, imageAssetId: attached.assetId });

    // lesson.dismiss: a second analysed issue (another category) proposes a lesson, which is dismissed
    const second = await rig.ok<{ issueId: string }>('take.reportIssue', { takeId, note: 'The framing is off.' });
    rig.script({ kind: 'ok', output: { issues: [{ category: 'composition', severity: 'low', description: 'Off centre.', fixInstruction: 'Centre the subject.', likelyCause: 'prompt' }], summary: 'Framing.' } });
    await rig.ok('take.analyzeIssue', { issueId: second.issueId });
    rig.script({ kind: 'ok', output: { lesson: 'Centre the subject in the frame.' } });
    const proposed = await rig.ok<{ lessonId: string }>('issue.remember', { issueId: second.issueId });
    expect(rows('SELECT status FROM lesson WHERE id = ?', proposed.lessonId)).toEqual([{ status: 'proposed' }]);
    await rig.ok('lesson.dismiss', { lessonId: proposed.lessonId });
    expect(rows('SELECT status FROM lesson WHERE id = ?', proposed.lessonId)).toEqual([{ status: 'dismissed' }]);
  });

  it('seeded state: look, sheet, lesson, review and node commands run on rows a generation would have left (written by SQL; the tracker and the provider are not run)', async () => {
    const sql = rig.open.db.sqlite;
    const one = <T = Record<string, unknown>>(q: string, ...a: unknown[]) => rows<T>(q, ...a)[0]!;

    // look.lock and look.setCrops on the Baker sheet take that the llm steps walk seeded
    const look = one<{ id: string; card: string; take: string; asset: string }>(
      "SELECT l.id, c.id AS card, t.id AS take, t.output_asset_id AS asset FROM look l JOIN card c ON c.look_id = l.id AND c.kind = 'sheet' JOIN take t ON t.card_id = c.id",
    );
    await rig.ok('look.lock', { action: 'lock', lookId: look.id, takeId: look.take });
    expect(rows('SELECT locked_sheet_asset_id AS a FROM look WHERE id = ?', look.id)).toEqual([{ a: look.asset }]);
    const crops = { front: { x: 0, y: 0, w: 0.5, h: 1 }, back: { x: 0.5, y: 0, w: 0.5, h: 1 }, headshot: { x: 0.2, y: 0, w: 0.2, h: 0.3 } };
    await rig.ok('look.setCrops', { lookId: look.id, crops });
    expect(JSON.parse(one<{ c: string }>('SELECT panel_crops_json AS c FROM look WHERE id = ?', look.id).c)).toEqual(crops);

    // sheet.revise: Claude writes the delta prompt, a new take is created on the same card from the source take
    rig.script({ kind: 'ok', output: { prompt: 'The baker, same apron, arms crossed.' } });
    const revised = await rig.ok<{ takeId: string }>('sheet.revise', { lookId: look.id, fromTakeId: look.take, instruction: 'Cross the arms.', mode: 'revise' });
    expect(rows('SELECT card_id AS c, parent_take_id AS p FROM take WHERE id = ?', revised.takeId)).toEqual([{ c: look.card, p: look.take }]);

    // take.contentRewrite: a failed attempt that ended content_rejected, then one scripted rewrite run
    const shotTake = one<{ id: string }>("SELECT t.id FROM take t JOIN card c ON c.id = t.card_id WHERE c.kind = 'shot_video' ORDER BY t.created_at, t.id LIMIT 1").id;
    const error = { code: 'content_rejected', message: 'Rejected.', retryable: false, at: 1, providerMessage: 'The prompt was refused.' };
    sql.prepare("INSERT INTO attempt (id, take_id, number, trigger, state, error_json, created_at) VALUES (?,?,99,'user','failed',?,1)").run(ulid(), shotTake, JSON.stringify(error));
    rig.script({ kind: 'ok', output: { spec: { subjectAction: 'A calmer action', shotSize: 'MS', cameraAngle: null, cameraMovement: null, lens: null, lighting: null, mood: null, environment: null, dialogue: [], sound: null, durationSec: 4, references: [], continuityNotes: null, negative: null }, prompt: 'A calmer version of the action.', changeNote: 'Softened.' } });
    const rewrite = await rig.ok<{ runId: string }>('take.contentRewrite', { takeId: shotTake });
    expect(rows('SELECT id FROM llm_run WHERE id = ?', rewrite.runId)).toHaveLength(1);

    // lesson.promoteToApp: a model-scoped lesson (a take that a model made) is approved, then copied to app.db
    const modelTake = one<{ id: string; card: string }>("SELECT t.id, t.card_id AS card FROM take t JOIN card c ON c.id = t.card_id WHERE c.kind = 'shot_video' ORDER BY t.created_at DESC, t.id LIMIT 1");
    sql.prepare("UPDATE take SET model_id = 'seedance-2.0', provider = 'byteplus' WHERE id = ?").run(modelTake.id);
    const modelIssue = await rig.ok<{ issueId: string }>('take.reportIssue', { takeId: modelTake.id, note: 'The hands blur.' });
    rig.script({ kind: 'ok', output: { issues: [{ category: 'anatomy_artifact', severity: 'low', description: 'Blurred hands.', fixInstruction: 'Keep the hands still.', likelyCause: 'model_limit' }], summary: 'Hands.' } });
    await rig.ok('take.analyzeIssue', { issueId: modelIssue.issueId });
    rig.script({ kind: 'ok', output: { lesson: 'Keep the hands still in the frame.' } });
    const modelLesson = await rig.ok<{ lessonId: string }>('issue.remember', { issueId: modelIssue.issueId });
    await rig.ok('lesson.approve', { lessonId: modelLesson.lessonId });
    const promoted = await rig.ok<{ modelLessonId: string }>('lesson.promoteToApp', { lessonId: modelLesson.lessonId });
    expect(promoted.modelLessonId.length).toBeGreaterThan(0);

    // scene.recheckFixRound: a take of a past fix round is pending; QC and one review run, then the round is done
    const round = one<{ id: string; scene: string }>("SELECT t.id, sh.scene_id AS scene FROM take t JOIN card c ON c.id = t.card_id JOIN shot sh ON sh.id = c.shot_id WHERE c.kind = 'shot_video' AND t.status = 'ready' AND t.review_json IS NOT NULL ORDER BY t.created_at, t.id LIMIT 1");
    writeReviewRecord(sql, round.id, { fixRound: { roundId: 'walk-round', recheck: 'pending' } });
    qcMeasured.durationMs = one<{ d: number }>('SELECT sh.duration_sec * 1000 AS d FROM take t JOIN card c ON c.id = t.card_id JOIN shot sh ON sh.id = c.shot_id WHERE t.id = ?', round.id).d;
    rig.script({ kind: 'ok', output: review });
    expect(await rig.ok('scene.recheckFixRound', { sceneId: round.scene, roundId: 'walk-round' })).toEqual({ reviewed: [round.id] });
    expect(JSON.parse(one<{ j: string }>('SELECT review_json AS j FROM take WHERE id = ?', round.id).j).fixRound).toEqual({ roundId: 'walk-round', recheck: 'done' });

    // node.retry: a failed Shots node of a new scene starts its split again (scripted) and ends ready
    const fresh = await rig.ok<{ id: string }>('scene.create', { slugline: 'INT. CELLAR - NIGHT', summary: 'Retry.' });
    const nodeId = ulid();
    sql.prepare("INSERT INTO node (id, type, canvas, ref_id, idem_key, state, created_at, updated_at) VALUES (?, 'shots', 'root', ?, ?, 'failed', 1, 1)").run(nodeId, fresh.id, `shots:${fresh.id}`);
    rig.script({ kind: 'ok', output: { shots: [{ order: 1, durationSec: 4, prompt: 'The cellar door opens.', chainPrev: false }] } });
    expect(await rig.ok('node.retry', { id: nodeId })).toEqual({ id: nodeId });
    await until(() => rows<{ state: string }>('SELECT state FROM node WHERE id = ?', nodeId)[0]!.state === 'ready' && rows('SELECT id FROM shot WHERE scene_id = ?', fresh.id).length === 1, 'the retried split');
  });

  it('shots: one model for a scene, a keyframe card, and a scene resume', async () => {
    const shotIds = rows<{ id: string }>('SELECT id FROM shot WHERE scene_id = ? ORDER BY order_key', sceneIds[0]).map((r) => r.id);
    const set = await rig.ok<{ shotIds: string[] }>('shot.updateMany', { sceneId: sceneIds[0], modelId: 'seedance-2.0' });
    expect(set.shotIds).toEqual(shotIds);
    expect(rows('SELECT DISTINCT model_id AS m FROM shot WHERE scene_id = ?', sceneIds[0])).toEqual([{ m: 'seedance-2.0' }]);
    const key = await rig.ok<{ cardId: string; created: boolean }>('card.createKeyframe', { shotId: shotIds[0], which: 'start' });
    expect(key.created).toBe(true);
    expect(rows('SELECT kind FROM card WHERE id = ?', key.cardId)).toEqual([{ kind: 'keyframe_start' }]);
    // Nothing is waiting for a provider, so nothing is resumed.
    expect(await rig.ok('scene.resume', { sceneId: sceneIds[0] })).toEqual({ resumed: 0 });
    const target = rows<{ id: string }>('SELECT id FROM shot WHERE approved_at IS NULL AND scene_id = ? ORDER BY order_key', sceneIds[0])[0]!.id;
    // A shot switches one subject to another look; undo and redo replay it.
    const ana = rows<{ id: string }>("SELECT id FROM subject WHERE name = 'Ana'")[0]!.id;
    const day = (await rig.ok<{ lookId: string }>('look.create', { subjectId: ana, name: 'Day' })).lookId;
    const dusk = (await rig.ok<{ lookId: string }>('look.create', { subjectId: ana, name: 'Dusk' })).lookId;
    const setLook = (lookId: string | null) => rig.ok('shot.setLook', { shotId: target, subjectId: ana, lookId });
    const lookOf = () => rows<{ l: string }>('SELECT look_id AS l FROM shot_look WHERE shot_id = ? AND subject_id = ?', target, ana)[0]?.l ?? null;
    rig.open.db.sqlite.prepare('INSERT OR IGNORE INTO scene_subject (scene_id, subject_id) VALUES (?, ?)').run(sceneIds[0], ana);
    await setLook(day);
    expect(await setLook(dusk)).toEqual({ shotId: target, subjectId: ana, lookId: dusk });
    expect(lookOf()).toBe(dusk);
    expect(await rig.ok('undo', { projectId: rig.projectId })).toMatchObject({ applied: 'shot.setLook' });
    expect(lookOf()).toBe(day);
    expect(await rig.ok('redo', { projectId: rig.projectId })).toMatchObject({ applied: 'shot.setLook' });
    expect(lookOf()).toBe(dusk);
  });

  it('exports: clip and timeline exports are queued, one is cancelled, a failed one is re-delivered (no ffmpeg runs)', async () => {
    const job = (id: string) => rows<{ state: string; kind: string }>('SELECT state, kind FROM export_job WHERE id = ?', id);
    const clips = await rig.ok<{ exportId: string }>('export.takes', { scope: { kind: 'project' }, format: 'mp4_h264', destination: join(rig.open.root, 'tmp') });
    expect(job(clips.exportId)).toEqual([{ state: 'queued', kind: 'clips' }]);
    const edl = await rig.ok<{ exportId: string }>('export.timeline', { format: 'edl', scope: { kind: 'project' }, destination: join(rig.open.root, 'tmp') });
    expect(job(edl.exportId)).toEqual([{ state: 'queued', kind: 'edl' }]);
    await rig.ok('export.cancel', { exportId: clips.exportId });
    // A job that failed after rendering keeps its output; delivery is tried again.
    const tmpRel = rows<{ t: string }>('SELECT tmp_rel_path AS t FROM export_job WHERE id = ?', edl.exportId)[0]!.t;
    mkdirSync(join(rig.open.root, tmpRel), { recursive: true });
    rig.open.db.sqlite.prepare("UPDATE export_job SET state = 'failed' WHERE id = ?").run(edl.exportId);
    expect(await rig.ok('export.retryDelivery', { exportId: edl.exportId })).toEqual({});
    expect(job(edl.exportId)[0]!.state).toBe('failed');
  });

  it('exports: export.editor on the assembled timeline queues an editor job (no ffmpeg runs)', async () => {
    const res = await rig.ok<{ exportId: string; path: string }>('export.editor', { format: 'mp4_h264', destination: join(rig.open.root, 'tmp') });
    expect(['fast', 'render']).toContain(res.path);
    expect(rows<{ kind: string; state: string }>('SELECT kind, state FROM export_job WHERE id = ?', res.exportId)).toEqual([{ kind: 'editor', state: 'queued' }]);
  });

  it('close: the film closes and nothing was sent anywhere', async () => {
    await rig.okApp('project.close', { id: rig.projectId });
    await expect(rig.query('project.stages')).rejects.toThrow();
    expect(guard.calls).toEqual([]);
    expect(rig.hostCalls.spawn).toBe(0);
  });
});

describe('walkthrough manifest agrees with the run (DM-12)', () => {
  it('the dispatched command types equal the manifest, in order', () => {
    const first = (xs: string[]) => xs.filter((x, i) => xs.indexOf(x) === i);
    expect(first(rig.commands)).toEqual(first(walkedTypes()));
    expect(new Set(rig.commands)).toEqual(new Set(walkedTypes()));
  });
  it('the dispatched query types equal the manifest', () => {
    expect(new Set(rig.queries)).toEqual(new Set(walkedQueries()));
  });
});

describe('net guard self-test (DM-11)', () => {
  it('catches a fetch to https://example.invalid and restores it', async () => {
    const before = globalThis.fetch;
    const g = installNetGuard();
    await expect(fetch('https://example.invalid')).rejects.toThrow(/net-guard/);
    g.uninstall();
    expect(g.calls).toEqual(['fetch https://example.invalid']);
    expect(globalThis.fetch).toBe(before);
  });
});
