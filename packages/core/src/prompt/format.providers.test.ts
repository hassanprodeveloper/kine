// Per-provider golden tests for the shot prompt formatter (SG-05, V7-T04): one three-cut shot, two characters and a location, each real manifest.
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROMPT_SWITCHES, type ModelManifest, type ShotCut, type ShotSpec } from '@kine/schema';
import { manifest as seedance25 } from '../providers/byteplus/models/seedance-2-5';
import { manifest as seedance20 } from '../providers/byteplus/models/seedance-2-0';
import { manifest as kling30 } from '../providers/kling/models/kling-3-0-omni';
import { manifest as kling40 } from '../providers/kling/models/kling-4-0';
import { manifest as minimax } from '../providers/minimax/models/minimax-h3';
import { manifest as flare } from '../providers/openai/models/gpt-image-2-6-flare';
import { manifest as gemini } from '../providers/google/models/gemini-3-pro-image';
import { formatShotPrompt, type FormatRef, type ShotFormatContext } from './format';

const spec: ShotSpec = {
  subjectAction: 'Ana and Ben argue in the cellar.', shotSize: 'MS', cameraAngle: 'low angle', cameraMovement: 'slow push', lens: '35mm', lighting: 'warm lantern glow',
  mood: 'tense', environment: 'a dim cellar', dialogue: [], sound: 'dripping water', durationSec: 9, references: [], continuityNotes: 'lantern stays lit', negative: 'blur, text',
};
const cut = (ord: number, s: number, e: number, action: string): ShotCut => ({ ord, startSec: s, endSec: e, framing: 'MS', angle: null, move: null, action, dialogue: null, refs: [] });
const cuts = [cut(1, 0, 3, 'Ana lights the lantern.'), cut(2, 3, 6, 'Ben steps out of the dark.'), cut(3, 6, 9, 'They face each other.')];
const ref = (role: FormatRef['role'], id: string, name: string): FormatRef => ({ role, subjectId: id, name, ref: { kind: 'image', assetId: `a-${id}` } });
const refs = [ref('character', 'ana', 'Ana'), ref('character', 'ben', 'Ben'), ref('location', 'cel', 'Cellar')];
const subjects = [{ id: 'ana', name: 'Ana', kind: 'character' }, { id: 'ben', name: 'Ben', kind: 'character' }, { id: 'cel', name: 'Cellar', kind: 'location' }];
const ctxFor = (m: ModelManifest, over: Partial<ShotFormatContext> = {}): ShotFormatContext => ({
  manifest: m, constants: null, continuity: null, switches: DEFAULT_PROMPT_SWITCHES, refs, subjects, style: { inVideoPrompts: false, text: null, lockAxes: null }, cameraLock: null, dialogueLanguage: 'English', promptOverride: null, ...over,
});
const golden = (n: string) => `./__golden__/providers/${n}.txt`;
const withCaps = (m: ModelManifest, caps: Record<string, unknown>) => ({ ...m, capabilities: { ...m.capabilities, ...caps } }) as ModelManifest;

const cases: [string, ModelManifest][] = [
  ['seedance-2-5', seedance25], ['seedance-2-0', seedance20], ['kling-3-0-omni', kling30], ['kling-4-0', kling40], ['minimax-h3', minimax], ['gpt-image-2-6-flare', flare], ['gemini-3-pro-image', gemini],
];

describe('formatShotPrompt per provider manifest (SG-05)', () => {
  for (const [name, m] of cases) {
    it(`${name}: golden, every cut once in order`, async () => {
      const r = formatShotPrompt(spec, cuts, ctxFor(m));
      await expect(r.prompt).toMatchFileSnapshot(golden(name));
      const at = cuts.map((c) => r.prompt.indexOf(c.action));
      expect(at.every((i) => i >= 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      for (const c of cuts) expect(r.prompt.split(c.action)).toHaveLength(2);
      expect(r.chars).toBe(r.prompt.length);
    });
  }

  it('ref token syntax follows refSyntax', () => {
    for (const m of [seedance25, seedance20, minimax]) expect(formatShotPrompt(spec, cuts, ctxFor(m)).prompt).toContain('The person in Image 1 is Ana.');
    for (const m of [kling30, kling40]) expect(formatShotPrompt(spec, cuts, ctxFor(m)).prompt).toContain('The person in @Ana is Ana.');
  });

  it('word-described refs (syntax none) carry no ownership sentence', () => {
    for (const m of [flare, gemini]) {
      const p = formatShotPrompt(spec, cuts, ctxFor(m)).prompt;
      expect(p).not.toMatch(/The (person|place|object) in /);
    }
  });

  it('negative: field goes to `negative`, inline becomes Avoid, none is dropped and listed', () => {
    const field = formatShotPrompt(spec, cuts, ctxFor(withCaps(seedance25, { negativePrompt: 'field' })));
    expect(field.negative).toBe('blur, text');
    expect(field.prompt).not.toContain('Avoid:');
    const inline = formatShotPrompt(spec, cuts, ctxFor(kling40));
    expect(inline.negative).toBeUndefined();
    expect(inline.prompt).toContain('Avoid: blur, text');
    const none = formatShotPrompt(spec, cuts, ctxFor(gemini));
    expect(none.negative).toBeUndefined();
    expect(none.prompt).not.toContain('Avoid:');
    expect(none.truncatedFields).toContain('negative');
  });

  it('a Kling prompt over recommendedChars is trimmed in spec order', () => {
    const long = { ...spec, sound: 's'.repeat(800), mood: 'm'.repeat(800), lighting: 'l'.repeat(800), continuityNotes: 'c'.repeat(800) };
    const r = formatShotPrompt(long, cuts, ctxFor(kling30));
    expect(r.truncatedFields.filter((f) => f !== 'style').slice(0, 2)).toEqual(['sound', 'mood']);
    expect(r.truncatedFields).not.toContain('lighting');
    expect(r.chars).toBeLessThanOrEqual(kling30.capabilities.prompt.recommendedChars ?? 0);
  });
});
