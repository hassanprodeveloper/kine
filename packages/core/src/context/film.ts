// Film context (08 §8): `context/film.md` plus its history. Every revision is also saved as
// `context/history/NNN.md` with a `film_context_rev` row (02 §3); all files go through the atomic writer (10 §4).
import type { FilmBrief, ScriptExtractOutput } from '@kine/schema';
import { FILM_TYPE_PRESETS, VISUAL_STYLE_PRESETS } from '../film/presets';
import { ulid } from 'ulid';
import type { OpenProject } from '../project/service';
import { writeTextAtomic } from '../storage/atomic';

export const FILM_CONTEXT_REL_PATH = 'context/film.md';
export type FilmContextSource = 'llm' | 'user';

const historyRelPath = (rev: number): string => `context/history/${String(rev).padStart(3, '0')}.md`;

/**
 * Writes a new film context revision. Runs in the caller's transaction when there is one (nested calls join it), so a
 * rollback leaves no `film_context_rev` row. `rev` = number of revisions + 1. `now` is the engine clock (ms epoch).
 */
export function writeFilmContext(project: OpenProject, markdown: string, source: FilmContextSource, now: number = Date.now()): { rev: number; relPath: string } {
  return project.tx((tx) => {
    const last = tx.sqlite.prepare('SELECT COUNT(*) AS n FROM film_context_rev').get() as { n: number };
    const rev = last.n + 1;
    const relPath = historyRelPath(rev);
    writeTextAtomic(project.root, relPath, markdown);
    writeTextAtomic(project.root, FILM_CONTEXT_REL_PATH, markdown);
    tx.sqlite
      .prepare('INSERT INTO film_context_rev (id, rel_path, source, created_at) VALUES (?,?,?,?)')
      .run(ulid(), relPath, source, now);
    return { rev, relPath };
  });
}

/** Scenes in script order; their position (1-based) is the scene number used for folders and lines (`S001`). */
export const orderedScenes = (out: ScriptExtractOutput): ScriptExtractOutput['scenes'] =>
  out.scenes.map((s, i) => ({ s, i })).sort((a, b) => a.s.number - b.s.number || a.i - b.i).map((x) => x.s);

const castLine = (s: ScriptExtractOutput['subjects'][number]): string => {
  const parts = [
    s.role,
    s.ageRange === null ? null : `age ${s.ageRange}`,
    s.look === null ? null : `look ${s.look}`,
    s.personality === null ? null : `personality ${s.personality}`,
    s.voiceDescription === null ? null : `voice ${s.voiceDescription}`,
  ].filter((p): p is string => p !== null);
  return `- ${s.name} (${s.kind})${parts.length > 0 ? `: ${parts.join('; ')}` : ''}`;
};

const sceneLine = (s: ScriptExtractOutput['scenes'][number], n: number): string => {
  const head = `S${String(n).padStart(3, '0')} ${s.slugline ?? '(slugline missing)'}`;
  const summary = s.summary === null ? '' : `: ${s.summary}`;
  const dur = s.estDurationSec === null ? '' : ` (about ${s.estDurationSec} s)`;
  return `- ${head}${summary}${dur}`;
};

const NOT_SET = '_Not set yet._';

const typeText = (b: FilmBrief): string => (b.type === 'other' ? (b.typeOther ?? FILM_TYPE_PRESETS.other.label) : FILM_TYPE_PRESETS[b.type].label);
const styleText = (b: FilmBrief): string => (b.style === 'custom' ? (b.styleCustom ?? VISUAL_STYLE_PRESETS.custom.label) : VISUAL_STYLE_PRESETS[b.style].label);

/** DL-97 (5): the brief fills these two sections; nothing is invented beyond its fields and preset fragments. */
const loglineLines = (b: FilmBrief): string[] => [
  ...(b.description !== undefined && b.description.trim() !== '' ? [b.description.trim(), ''] : []),
  `${typeText(b)}, ${b.length}, ${b.aspectRatio}${b.tone.length > 0 ? `, tone: ${b.tone.join(', ')}` : ''}.`,
];
const styleLines = (b: FilmBrief): string[] => [
  b.style === 'custom' ? styleText(b) : `${styleText(b)}: ${VISUAL_STYLE_PRESETS[b.style].guide}.`,
  ...(b.style !== 'custom' && b.styleCustom !== undefined && b.styleCustom.trim() !== '' ? [`Also: ${b.styleCustom.trim()}.`] : []),
];

/**
 * film.md v1 from an extraction (08 §8): the sections the extraction can fill (Cast & things, Scenes) carry its
 * content, the others say so. Nothing is invented; dialogue stays in the run output (Q-1-17a).
 */
export function buildFilmMarkdown(out: ScriptExtractOutput, brief?: FilmBrief): string {
  const scenes = orderedScenes(out).map((s, i) => sceneLine(s, i + 1));
  const cast = out.subjects.map(castLine);
  return [
    '# Film context',
    '',
    '## Logline & world',
    '',
    ...(brief === undefined ? [NOT_SET] : loglineLines(brief)),
    '',
    '## Visual style',
    '',
    ...(brief === undefined ? [NOT_SET] : styleLines(brief)),
    '',
    '## Cast & things',
    '',
    ...(cast.length > 0 ? cast : [NOT_SET]),
    '',
    '## Continuity rules',
    '',
    NOT_SET,
    '',
    '## Scenes',
    '',
    ...(scenes.length > 0 ? scenes : [NOT_SET]),
    '',
    '## Lessons',
    '',
    NOT_SET,
    '',
  ].join('\n');
}
