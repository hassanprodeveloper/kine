import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ShotSpec } from '@kine/schema';
import { manifest as seedance } from '../providers/byteplus/models/seedance-2-5';
import { formatShotPrompt, type FormatRef, type ShotFormatContext } from '../prompt/format';
import { sceneConstantsBlock } from '../scene/bible';
import { EVAL_CASES } from './cases';
import { EvalCaseSchema, EvalSettingSchema, RunConfigSchema, type EvalCase, type EvalSetting } from './config';
import { cellsOf } from './harness';
import { EVAL_SETTINGS, HYPOTHESES } from './settings';

const byId = (id: string): EvalSetting => EVAL_SETTINGS.find((s) => s.id === id)!;
const baseline = byId('baseline');

describe('cases', () => {
  it('has the three fixed cases, each valid with a bible and style text', () => {
    expect(EVAL_CASES.map((c) => c.id)).toEqual(['dialogue-two-people', 'location-walk', 'prop-handoff']);
    for (const c of EVAL_CASES) {
      expect(EvalCaseSchema.safeParse(c).success).toBe(true);
      expect(c.style.text.trim()).not.toBe('');
      expect(c.scene.bible.place.trim()).not.toBe('');
    }
  });
  it('prop-handoff has two characters and a prop; location-walk has a character and a location', () => {
    const kinds = (id: string) => EVAL_CASES.find((c) => c.id === id)!.subjects.map((s) => s.kind).sort();
    expect(kinds('prop-handoff')).toEqual(['character', 'character', 'prop']);
    expect(kinds('location-walk')).toContain('location');
    expect(kinds('location-walk')).toContain('character');
  });
  it('dialogue speakers are subject keys', () => {
    for (const c of EVAL_CASES) for (const d of c.shot.dialogue) expect(c.subjects.map((s) => s.key)).toContain(d.speaker);
  });
});

describe('settings', () => {
  it('has six unique ids matching ^[a-z_]+$', () => {
    expect(EVAL_SETTINGS.map((s) => s.id)).toEqual(['baseline', 'style_assets_only', 'style_video_only', 'style_none', 'ownership_off', 'constants_off']);
    expect(new Set(EVAL_SETTINGS.map((s) => s.id)).size).toBe(6);
    for (const s of EVAL_SETTINGS) expect(s.id).toMatch(/^[a-z_]+$/);
  });
  it('baseline is everything on with no hypothesis', () => {
    expect(baseline).toMatchObject({ hypothesis: null, stylePolicy: { inAssetImages: true, inVideoPrompts: true }, promptSwitches: { ownershipSentences: true, constantsBlock: true } });
  });
  it('names the hypotheses', () => {
    expect(HYPOTHESES).toEqual({ H1: 'Style text placement (DL-104 (4))', H2: 'Ownership sentences (DL-113 (2))', H3: 'Scene constants block (DL-112, DL-113 (2))' });
  });
  it('each non-baseline setting differs from baseline only in its hypothesis fields', () => {
    const expected: Record<string, { hypothesis: string; changed: Record<string, boolean> }> = {
      style_assets_only: { hypothesis: 'H1', changed: { 'stylePolicy.inVideoPrompts': false } },
      style_video_only: { hypothesis: 'H1', changed: { 'stylePolicy.inAssetImages': false } },
      style_none: { hypothesis: 'H1', changed: { 'stylePolicy.inVideoPrompts': false, 'stylePolicy.inAssetImages': false } },
      ownership_off: { hypothesis: 'H2', changed: { 'promptSwitches.ownershipSentences': false } },
      constants_off: { hypothesis: 'H3', changed: { 'promptSwitches.constantsBlock': false } },
    };
    const flat = (s: EvalSetting): Record<string, boolean> => ({
      'stylePolicy.inAssetImages': s.stylePolicy.inAssetImages, 'stylePolicy.inVideoPrompts': s.stylePolicy.inVideoPrompts,
      'promptSwitches.ownershipSentences': s.promptSwitches.ownershipSentences, 'promptSwitches.constantsBlock': s.promptSwitches.constantsBlock,
    });
    for (const [id, e] of Object.entries(expected)) {
      const s = byId(id);
      expect(s.hypothesis).toBe(e.hypothesis);
      const diff = Object.entries(flat(s)).filter(([k, v]) => v !== flat(baseline)[k]);
      expect(Object.fromEntries(diff)).toEqual(e.changed);
    }
  });
});

const spec = (c: EvalCase): ShotSpec => ({
  subjectAction: c.shot.subjectAction, shotSize: c.shot.shotSize, cameraAngle: c.shot.cameraAngle, cameraMovement: c.shot.cameraMovement,
  dialogue: [], durationSec: c.shot.durationSec, references: [],
}) as unknown as ShotSpec;

const ctxOf = (c: EvalCase, s: EvalSetting): ShotFormatContext => {
  const character = c.subjects.find((x) => x.kind === 'character')!;
  const refs: FormatRef[] = [{ role: 'character', subjectId: character.key, name: character.name, ref: { kind: 'image', assetId: `a-${character.key}` } }];
  return {
    manifest: { capabilities: { ...seedance.capabilities, nativeAudio: 'optional', negativePrompt: 'inline', prompt: { maxChars: 8000, refSyntax: 'image_n_text' } } } as unknown as ShotFormatContext['manifest'],
    constants: sceneConstantsBlock(c.scene.bible), continuity: null, refs,
    subjects: c.subjects.map((x) => ({ id: x.key, name: x.name, kind: x.kind })),
    style: { inVideoPrompts: s.stylePolicy.inVideoPrompts, text: c.style.text, lockAxes: null },
    switches: s.promptSwitches, cameraLock: null, dialogueLanguage: 'English', promptOverride: null,
  };
};

describe('formatShotPrompt under each setting', () => {
  const has = { constants: (p: string, c: EvalCase) => p.includes(sceneConstantsBlock(c.scene.bible)), own: (p: string) => /The (person|object|place) in /.test(p), style: (p: string, c: EvalCase) => p.includes(c.style.text) };
  const expectedOn: Record<string, { constants: boolean; own: boolean; style: boolean }> = {
    baseline: { constants: true, own: true, style: true },
    style_video_only: { constants: true, own: true, style: true },
    style_assets_only: { constants: true, own: true, style: false },
    style_none: { constants: true, own: true, style: false },
    ownership_off: { constants: true, own: false, style: true },
    constants_off: { constants: false, own: true, style: true },
  };
  for (const c of EVAL_CASES) {
    for (const s of EVAL_SETTINGS) {
      it(`${c.id} / ${s.id}`, () => {
        const p = formatShotPrompt(spec(c), [], ctxOf(c, s)).prompt;
        expect({ constants: has.constants(p, c), own: has.own(p), style: has.style(p, c) }).toEqual(expectedOn[s.id]);
      });
    }
  }
});

describe('setting schema', () => {
  it('accepts an underscore id', () => {
    expect(EvalSettingSchema.safeParse({ ...baseline, id: 'style_none' }).success).toBe(true);
    expect(EvalSettingSchema.safeParse({ ...baseline, id: 'Bad Id' }).success).toBe(false);
  });
});

describe('ci config', () => {
  it('gives 3 cases × 6 settings = 18 cells', () => {
    const cfg = RunConfigSchema.parse(JSON.parse(readFileSync(resolve(__dirname, '../../../../tooling/eval/ci.config.json'), 'utf8')));
    expect(cellsOf(cfg)).toHaveLength(18);
  });
});
