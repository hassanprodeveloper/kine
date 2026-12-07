// Shot prompt formatter (spec 05 §6 steps 0-6, DL-105, DL-104, DL-113). Pure: no DB, files, clock or env; same input, same bytes.
import type { CameraLock, ModelManifest, PromptSwitches, ShotCut, ShotSpec } from '@kine/schema';
import { kineError } from '../errors';
import type { FormattedPrompt, ResolvedRef } from '../providers/types';

type RefRole = ShotSpec['references'][number]['role'];

export interface FormatRef {
  role: RefRole;
  subjectId: string | null;
  name: string | null;
  /** The ref as Generate sends it, minus the token this formatter assigns. */
  ref: Omit<ResolvedRef, 'token'>;
}

export interface ShotFormatContext {
  manifest: Pick<ModelManifest, 'capabilities'>;
  /** `sceneConstantsBlock(bible)` text, or null when the scene has no bible. */
  constants: string | null;
  /** `continuityBlock(endState)` text of the previous shot, or null (first shot, no end state, switch off). Never trimmed. */
  continuity: string | null;
  refs: FormatRef[];
  subjects: { id: string; name: string; kind: string }[];
  /** `text` comes from `styleBlockText(project, sceneOverride)`, so a scene override has already replaced the project style. */
  style: { inVideoPrompts: boolean; text: string | null; lockAxes: string | null };
  /** V10-T06: `promptSwitchesOf(sqlite)`; off drops the constants block (step 0) or the ownership sentences (step 1a). */
  switches: PromptSwitches;
  cameraLock: CameraLock | null;
  dialogueLanguage: string;
  promptOverride: string | null;
}

const FRAME_ROLES: readonly RefRole[] = ['keyframe_start', 'chain_frame', 'keyframe_end'];
const OWNED: Partial<Record<RefRole, string>> = { character: 'person', prop: 'object', location: 'place' };
const ORDER: RefRole[] = ['keyframe_start', 'chain_frame', 'keyframe_end', 'character', 'prop', 'location', 'style', 'voice'];
const KIND_WORD = { image: 'Image', video: 'Video', audio: 'Audio', first_frame: 'Image', last_frame: 'Image' } as const;

const num = (n: number): string => String(Math.round(n * 1000) / 1000);
const present = (v: string | null | undefined): v is string => typeof v === 'string' && v.trim() !== '';

/** The one cut a spec describes (DL-105 (3)); `cuts = []` formats as this. */
export function cutFromSpec(spec: ShotSpec): ShotCut {
  return {
    ord: 1, startSec: 0, endSec: spec.durationSec, framing: spec.shotSize, angle: spec.cameraAngle, move: spec.cameraMovement,
    action: spec.subjectAction, dialogue: null, refs: spec.references,
  };
}

/** Step 1 + 2: ordered refs with tokens. Frames carry no token and are not numbered. */
function assignTokens(refs: FormatRef[], syntax: string): { ref: FormatRef; token: string }[] {
  const ordered = ORDER.flatMap((role) => refs.filter((r) => r.role === role));
  const counts: Record<string, number> = {};
  return ordered.map((r) => {
    if (FRAME_ROLES.includes(r.role)) return { ref: r, token: '' };
    const word = KIND_WORD[r.ref.kind];
    counts[word] = (counts[word] ?? 0) + 1;
    const n = counts[word];
    const plain = `${word} ${n}`;
    let token: string;
    switch (syntax) {
      case 'image_n_text': token = plain; break;
      case 'bracket_image_n': token = `[${word}${n}]`; break;
      case 'at_name': token = r.role === 'voice' || !present(r.name) ? `@${plain}` : `@${r.name}`; break;
      default: token = r.name ?? plain;
    }
    return { ref: r, token };
  });
}

const lockSentence = (lock: CameraLock): string =>
  lock.kind === 'static' ? 'Camera: static, no movement.' : `Camera: ${lock.move.replaceAll('_', ' ')} only, no other movement.`;

function overrideCheck(text: string, tokens: string[], maxChars: number): void {
  if (text.length > maxChars) throw kineError('preflight_failed', `The prompt is ${text.length} characters; this model allows ${maxChars}. Shorten it.`);
  const missing = tokens.filter((t) => !text.includes(t));
  if (missing.length > 0) throw kineError('preflight_failed', `The prompt is missing ref tokens: ${missing.join(', ')}.`);
}

export function formatShotPrompt(spec: ShotSpec, cuts: readonly ShotCut[], ctx: ShotFormatContext): FormattedPrompt {
  const caps = ctx.manifest.capabilities;
  const syntax = caps.prompt.refSyntax;
  const maxChars = caps.prompt.maxChars;
  const target = caps.prompt.recommendedChars ?? maxChars;
  const tokens = assignTokens(ctx.refs, syntax);
  const refsOrdered: ResolvedRef[] = tokens.map(({ ref, token }) => ({ ...ref.ref, token }));
  const nameOf = (r: FormatRef): string | null => r.name ?? ctx.subjects.find((s) => s.id === r.subjectId)?.name ?? null;
  const truncatedFields: string[] = [];

  // Step 6: override verbatim, length and token presence only.
  if (present(ctx.promptOverride)) {
    const required = syntax === 'none' ? [] : tokens.filter((t) => OWNED[t.ref.role] !== undefined).map((t) => t.token);
    overrideCheck(ctx.promptOverride, required, maxChars);
    return { prompt: ctx.promptOverride, refsOrdered, truncatedFields, chars: ctx.promptOverride.length };
  }

  const list = cuts.length > 0 ? cuts : [cutFromSpec(spec)];
  const multi = list.length > 1;
  const nativeAudio = caps.nativeAudio !== 'none';

  // Step 1a: ownership sentences.
  const ownership: string[] = [];
  if (syntax !== 'none' && ctx.switches.ownershipSentences) {
    for (const { ref, token } of tokens) {
      const noun = OWNED[ref.role];
      const name = nameOf(ref);
      if (noun !== undefined && name !== null) ownership.push(`The ${noun} in ${token} is ${name}.`);
    }
  }

  // Step 3 / 3a / 3b: cuts.
  const cutParts = (c: ShotCut, withLens: boolean): string[] => {
    const parts = [c.action];
    const shot = [c.framing, c.angle, withLens ? spec.lens : null].filter(present);
    if (shot.length > 0) parts.push(`Shot: ${shot.join(', ')}.`);
    if (ctx.cameraLock !== null) parts.push(lockSentence(ctx.cameraLock));
    else if (present(c.move)) parts.push(`Movement: ${c.move}.`);
    return parts;
  };
  const cutText = multi
    ? list.map((c) => `${num(c.startSec)}–${num(c.endSec)}s: ${[...cutParts(c, false), ...(nativeAudio && present(c.dialogue) ? [`Dialogue: ${c.dialogue}`] : [])].join(' ')}`)
    : [cutParts(list[0] as ShotCut, true).join('\n')];
  const lensLine = multi && present(spec.lens) ? `Lens: ${spec.lens}.` : null;

  // Dialogue (native-audio models only).
  const dialogue: string[] = [];
  if (nativeAudio) {
    const lang = /^(chinese|zh)/i.test(ctx.dialogueLanguage) ? '' : ` in ${ctx.dialogueLanguage}`;
    const spoken = new Set<string>();
    for (const l of spec.dialogue) {
      const speaker = ctx.subjects.find((s) => s.id === l.speakerSubjectId);
      if (speaker === undefined || spoken.has(speaker.id)) continue;
      spoken.add(speaker.id);
      const voice = tokens.find((t) => t.ref.role === 'voice' && t.ref.subjectId === speaker.id);
      if (voice === undefined || syntax === 'none') continue;
      const face = tokens.find((t) => t.ref.role === 'character' && t.ref.subjectId === speaker.id);
      dialogue.push(`${face === undefined ? '' : `${face.token} depicts ${speaker.name} and `}${speaker.name} uses the voice timbre from ${voice.token}.`);
    }
    for (const l of spec.dialogue) {
      const name = ctx.subjects.find((s) => s.id === l.speakerSubjectId)?.name ?? 'Speaker';
      dialogue.push(`${present(l.delivery) ? `${l.delivery} ` : ''}${name} says${lang}: {${l.line}}`);
    }
    if (!multi && present(list[0]?.dialogue)) dialogue.push(`Dialogue: ${list[0].dialogue}`);
  }

  // Step 3 style, per policy (DL-104).
  const styleOn = ctx.style.inVideoPrompts;
  if (!styleOn) truncatedFields.push('style');

  // Step 4 negative.
  let negative: string | undefined;
  let avoid: string | null = null;
  if (present(spec.negative)) {
    if (caps.negativePrompt === 'field') negative = spec.negative;
    else if (caps.negativePrompt === 'inline') avoid = `Avoid: ${spec.negative}`;
    else truncatedFields.push('negative');
  }
  if (!nativeAudio && present(spec.sound)) truncatedFields.push('sound');

  // Step 5 trim order.
  const fields = { sound: nativeAudio ? spec.sound : null, mood: spec.mood, continuity: spec.continuityNotes, lighting: spec.lighting, environment: spec.environment,
    styleText: styleOn ? ctx.style.text : null, styleLock: styleOn ? ctx.style.lockAxes : null };
  const TRIM = ['sound', 'mood', 'continuity', 'lighting', 'environment', 'styleText', 'styleLock'] as const;
  const dropped = new Set<string>();
  const render = (): string => {
    const f = (k: keyof typeof fields): string | null => (dropped.has(k) ? null : fields[k] ?? null);
    const blocks = [
      ctx.switches.constantsBlock ? ctx.constants : null,
      ctx.continuity,
      ownership.length > 0 ? ownership.join(' ') : null,
      cutText.join('\n'),
      lensLine,
      present(f('environment')) ? `Environment: ${f('environment')}.` : null,
      present(f('lighting')) ? `Lighting: ${f('lighting')}.` : null,
      present(f('mood')) ? `Mood: ${f('mood')}.` : null,
      present(f('styleText')) ? f('styleText') : null,
      present(f('styleLock')) ? f('styleLock') : null,
      dialogue.length > 0 ? dialogue.join('\n') : null,
      present(f('sound')) ? `Sound: ${f('sound')}.` : null,
      present(f('continuity')) ? `Continuity: ${f('continuity')}.` : null,
      avoid,
    ];
    return blocks.filter(present).join('\n');
  };
  let prompt = render();
  for (const k of TRIM) {
    if (prompt.length <= target) break;
    if (!present(fields[k])) continue;
    dropped.add(k);
    truncatedFields.push(k);
    prompt = render();
  }
  if (prompt.length > maxChars) {
    throw kineError('preflight_failed', `The prompt is ${prompt.length} characters; this model allows ${maxChars}. Shorten it.`);
  }
  return { prompt, ...(negative === undefined ? {} : { negative }), refsOrdered, truncatedFields, chars: prompt.length };
}
