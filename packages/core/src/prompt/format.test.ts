import { describe, expect, it } from 'vitest';
import { DEFAULT_PROMPT_SWITCHES, type ShotCut, type ShotSpec } from '@kine/schema';
import { manifest as seedance } from '../providers/byteplus/models/seedance-2-5';
import { styleBlockText } from '../domain/style';
import { continuityBlock } from './continuity';
import { formatShotPrompt, cutFromSpec, type ShotFormatContext, type FormatRef } from './format';

const spec: ShotSpec = {
  subjectAction: 'Ana lights a lantern.', shotSize: 'MS', cameraAngle: 'low angle', cameraMovement: 'slow push', lens: '35mm', lighting: 'warm lantern glow',
  mood: 'hushed', environment: 'a dim cellar', dialogue: [], sound: 'dripping water', durationSec: 6, references: [], continuityNotes: 'lantern stays lit', negative: 'blur',
};
const caps = (over: Record<string, unknown> = {}) => ({ capabilities: { ...seedance.capabilities, ...over } }) as unknown as ShotFormatContext['manifest'];
const base = (over: Partial<ShotFormatContext> = {}): ShotFormatContext => ({
  manifest: caps({ nativeAudio: 'optional', negativePrompt: 'inline', prompt: { maxChars: 4000, refSyntax: 'image_n_text' } }),
  constants: null, continuity: null, switches: DEFAULT_PROMPT_SWITCHES, refs: [], subjects: [{ id: 'ana', name: 'Ana', kind: 'character' }, { id: 'cel', name: 'Cellar', kind: 'location' }, { id: 'ben', name: 'Ben', kind: 'character' }],
  style: { inVideoPrompts: true, text: null, lockAxes: null }, cameraLock: null, dialogueLanguage: 'English', promptOverride: null, ...over,
});
const ref = (role: FormatRef['role'], subjectId: string, name: string, kind: FormatRef['ref']['kind'] = 'image'): FormatRef => ({ role, subjectId, name, ref: { kind, assetId: `a-${subjectId}` } });
const cut = (ord: number, s: number, e: number, action: string, move: string | null = null): ShotCut => ({ ord, startSec: s, endSec: e, framing: 'MS', angle: null, move, action, dialogue: null, refs: [] });
const golden = (name: string) => `./__golden__/${name}.txt`;

describe('formatShotPrompt (05 §6)', () => {
  it('(a) one cut, no bible, lock or refs; cuts = [] equals one cut from the spec', async () => {
    const a = formatShotPrompt(spec, [], base());
    expect(formatShotPrompt(spec, [cutFromSpec(spec)], base()).prompt).toBe(a.prompt);
    await expect(a.prompt).toMatchFileSnapshot(golden('one-cut'));
    expect(a.chars).toBe(a.prompt.length);
    expect(formatShotPrompt(spec, [], base())).toEqual(a);
  });
  it('(b) constants block first, verbatim', async () => {
    const constants = 'Scene constants:\nPlace: cellar\nTime: night';
    const r = formatShotPrompt(spec, [], base({ constants }));
    expect(r.prompt.startsWith(`${constants}\n`)).toBe(true);
    await expect(r.prompt).toMatchFileSnapshot(golden('constants'));
  });
  const refs = [ref('location', 'cel', 'Cellar'), ref('character', 'ana', 'Ana'), ref('character', 'ben', 'Ben')];
  it('(c) ownership sentences in token order; none with refSyntax none', async () => {
    const r = formatShotPrompt(spec, [], base({ refs }));
    expect(r.refsOrdered.map((x) => x.token)).toEqual(['Image 1', 'Image 2', 'Image 3']);
    expect(r.prompt).toContain('The person in Image 1 is Ana. The person in Image 2 is Ben. The place in Image 3 is Cellar.');
    await expect(r.prompt).toMatchFileSnapshot(golden('ownership'));
    const none = formatShotPrompt(spec, [], base({ refs, manifest: caps({ nativeAudio: 'optional', negativePrompt: 'inline', prompt: { maxChars: 4000, refSyntax: 'none' } }) }));
    expect(none.prompt).not.toContain('The person in');
  });
  it('(V10-T06) switches drop only their own text; both on equals the default', () => {
    const constants = 'Scene constants:\nPlace: cellar';
    const full = formatShotPrompt(spec, [], base({ constants, refs })).prompt;
    const noConst = formatShotPrompt(spec, [], base({ constants, refs, switches: { ownershipSentences: true, constantsBlock: false } })).prompt;
    expect(noConst).toBe(full.replace(`${constants}\n`, ''));
    const noOwn = formatShotPrompt(spec, [], base({ constants, refs, switches: { ownershipSentences: false, constantsBlock: true } })).prompt;
    expect(noOwn).toBe(full.replace('The person in Image 1 is Ana. The person in Image 2 is Ben. The place in Image 3 is Cellar.\n', ''));
    expect(noOwn).not.toMatch(/The (person|object|place) in /);
  });
  it('(d) camera lock on every cut', async () => {
    const cuts = [cut(1, 0, 3, 'A'), cut(2, 3, 6, 'B', 'whip pan')];
    const s = formatShotPrompt(spec, cuts, base({ cameraLock: { kind: 'static' } }));
    expect(s.prompt.match(/Camera: static, no movement\./g)).toHaveLength(2);
    expect(s.prompt).not.toContain('whip pan');
    const d = formatShotPrompt(spec, cuts, base({ cameraLock: { kind: 'move', move: 'dolly_in' } }));
    expect(d.prompt.match(/Camera: dolly in only, no other movement\./g)).toHaveLength(2);
    await expect(d.prompt).toMatchFileSnapshot(golden('lock-dolly-in'));
  });
  it('(e) three cuts: time blocks in order, shot-level sections once', async () => {
    const r = formatShotPrompt(spec, [cut(1, 0, 2, 'One'), cut(2, 2, 4, 'Two'), cut(3, 4, 6, 'Three')], base());
    expect(r.prompt.indexOf('0–2s:')).toBeLessThan(r.prompt.indexOf('2–4s:'));
    expect(r.prompt.indexOf('2–4s:')).toBeLessThan(r.prompt.indexOf('4–6s:'));
    expect(r.prompt.match(/Environment:/g)).toHaveLength(1);
    await expect(r.prompt).toMatchFileSnapshot(golden('three-cuts'));
  });
  it('(f) style off omits and lists it; scene override replaces project style', async () => {
    const text = styleBlockText({ filmLook: 'noir' }, { filmLook: 'pastel' });
    const on = formatShotPrompt(spec, [], base({ style: { inVideoPrompts: true, text, lockAxes: 'Lock: grain' } }));
    expect(on.prompt).toContain('pastel');
    expect(on.prompt).not.toContain('noir');
    await expect(on.prompt).toMatchFileSnapshot(golden('style-on'));
    const off = formatShotPrompt(spec, [], base({ style: { inVideoPrompts: false, text, lockAxes: 'Lock: grain' } }));
    expect(off.prompt).not.toContain('pastel');
    expect(off.prompt).not.toContain('grain');
    expect(off.truncatedFields).toContain('style');
  });
  it('(g) over budget trims in spec order and keeps constants, ownership and cut actions; else preflight_failed', () => {
    const constants = 'Scene constants:\nPlace: cellar';
    const style = { inVideoPrompts: true, text: 'Style: ' + 'x'.repeat(60), lockAxes: null };
    const full = formatShotPrompt(spec, [], base({ constants, refs, style }));
    const mk = (maxChars: number) => base({ constants, refs, style, manifest: caps({ nativeAudio: 'optional', negativePrompt: 'inline', prompt: { maxChars, refSyntax: 'image_n_text' } }) });
    const r1 = formatShotPrompt(spec, [], mk(full.chars - 5));
    expect(r1.truncatedFields).toEqual(['sound']);
    const r2 = formatShotPrompt(spec, [], mk(full.chars - 60));
    expect(r2.truncatedFields.slice(0, 2)).toEqual(['sound', 'mood']);
    const tight = formatShotPrompt(spec, [], mk(constants.length + 200));
    expect(tight.prompt).toContain(constants);
    expect(tight.prompt).toContain('The person in Image 1 is Ana.');
    expect(tight.prompt).toContain('Ana lights a lantern.');
    expect(() => formatShotPrompt(spec, [], mk(60))).toThrowError(/allows 60/);
  });
  it('(h) a non-empty override is returned verbatim; length and tokens are checked', () => {
    const o = 'Image 1 Image 2 Image 3 custom text';
    const r = formatShotPrompt(spec, [], base({ refs, promptOverride: o }));
    expect(r.prompt).toBe(o);
    expect(() => formatShotPrompt(spec, [], base({ refs, promptOverride: 'Image 1 only' }))).toThrowError(/missing ref tokens/);
    expect(() => formatShotPrompt(spec, [], base({ promptOverride: 'x'.repeat(5000) }))).toThrowError(/allows 4000/);
    expect(formatShotPrompt(spec, [], base({ promptOverride: '   ' })).prompt).toContain('Ana lights');
  });
  it('dialogue with a voice ref, negative field, frames carry no token', async () => {
    const withDlg: ShotSpec = { ...spec, dialogue: [{ speakerSubjectId: 'ana', line: 'Hello.', delivery: 'Softly,' }] };
    const r = formatShotPrompt(withDlg, [], base({
      refs: [ref('keyframe_start', '', '', 'first_frame'), ref('character', 'ana', 'Ana'), ref('voice', 'ana', 'Ana', 'audio')],
      manifest: caps({ nativeAudio: 'optional', negativePrompt: 'field', prompt: { maxChars: 4000, refSyntax: 'image_n_text' } }),
    }));
    expect(r.refsOrdered.map((x) => x.token)).toEqual(['', 'Image 1', 'Audio 1']);
    expect(r.negative).toBe('blur');
    await expect(r.prompt).toMatchFileSnapshot(golden('dialogue'));
  });
  it('(CT-07) continuity block follows the constants block, comes first without a bible, is never trimmed', async () => {
    const constants = 'Scene constants:\nPlace: cellar';
    const continuity = continuityBlock({ pose: 'crouched', position: 'left third', light: 'cold rim', props: ['rope', 'lamp'] });
    const r = formatShotPrompt(spec, [], base({ constants, continuity }));
    expect(r.prompt.startsWith(`${constants}\n${continuity}\n`)).toBe(true);
    await expect(r.prompt).toMatchFileSnapshot(golden('continuity'));
    const none = formatShotPrompt(spec, [], base({ continuity }));
    expect(none.prompt.startsWith(`${continuity}\n`)).toBe(true);
    await expect(none.prompt).toMatchFileSnapshot(golden('continuity-no-bible'));
    expect(continuityBlock({ pose: 'a', position: 'b', light: 'c', props: [] })).toBe('Continuity from the previous shot:\nPose: a\nPosition: b\nLight: c');
    expect(formatShotPrompt(spec, [], base({ continuity: null })).prompt).toBe(formatShotPrompt(spec, [], base()).prompt);
    expect(formatShotPrompt(spec, [], base({ constants, continuity })).prompt).toBe(r.prompt);
    const full = formatShotPrompt(spec, [], base({ constants, continuity, refs, style: { inVideoPrompts: true, text: 'Style: ' + 'x'.repeat(60), lockAxes: null } }));
    const tight = formatShotPrompt(spec, [], base({ constants, continuity, refs, style: { inVideoPrompts: true, text: 'Style: ' + 'x'.repeat(60), lockAxes: null }, manifest: caps({ nativeAudio: 'optional', negativePrompt: 'inline', prompt: { maxChars: full.chars - 5, refSyntax: 'image_n_text' } }) }));
    expect(tight.truncatedFields.length).toBeGreaterThan(0);
    expect(tight.prompt).toContain(continuity);
  });
});
