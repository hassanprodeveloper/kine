// The film preamble (DL-97 (5), plan §6.6): one assembler; the runner prepends it to the user context of every
// `scope: 'film'` step, so a step cannot forget the guide. Empty string for a film with no guide, film.md or style.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FILM_CONTEXT_REL_PATH } from '../../context/film';
import { parseBenchmarkJson, parsePreferencesJson } from '@kine/schema';
import { parseStyleBlock, styleBlockText } from '../../domain/style';
import { readGuide } from '../../film/guide';
import { effectiveProfile } from '../../director/profiles';
import { inputsFor, preferencesBlock, resolvePreferences } from '../../project/preferences';
import type { OpenProject } from '../../project/service';

export const FILM_GUIDE_INSTRUCTION = "Follow the Film guide. Every prompt you write must state the film's visual style in the guide's words; never switch style.";

function parseJson(raw: string | null | undefined): unknown {
  if (raw === null || raw === undefined) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readFilmMd(project: OpenProject): string | undefined {
  try {
    return readFileSync(join(project.root, FILM_CONTEXT_REL_PATH), 'utf8');
  } catch {
    return undefined;
  }
}

export const BENCHMARK_HEADING = '# Benchmark';
export const BENCHMARK_NOTE = 'References teach film grammar only; never copy their story, characters or images.';

/** DL-111 (6): the benchmark block; an empty part is omitted and a note with both parts empty gives no block. */
function benchmarkBlock(raw: string | null | undefined): string | null {
  const b = parseBenchmarkJson(raw ?? null);
  const learn = b?.learn.trim() ?? '';
  const avoid = b?.avoid.trim() ?? '';
  if (learn === '' && avoid === '') return null;
  return [BENCHMARK_HEADING, '', ...(learn === '' ? [] : [`Learn: ${learn}`]), ...(avoid === '' ? [] : [`Do not take: ${avoid}`]), '', BENCHMARK_NOTE].join('\n');
}

export const LESSONS_HEADING = '# Lessons for this generation';

export interface FilmContextParts {
  guide: string | null;
  preferences: string | null;
  benchmark: string | null;
  filmMd: string | null;
  style: string | null;
  /** FB2-T01 (spec 18 §3 item 2): `Video type: <label>` and, when the profile has any, `Structures: a, b`. Not used by `filmPreamble`. */
  profileSummary: string;
}

/** The part builders `filmPreamble` joins (guide, preferences, benchmark, film.md, style; the scene override when `sceneId` names a scene), plus the profile summary. */
export function filmContextParts(project: OpenProject, opts: { sceneId?: string } = {}): FilmContextParts {
  const sqlite = project.db.sqlite;
  const guide = readGuide(project)?.trim() ?? '';
  const filmMd = readFilmMd(project)?.trim() ?? '';
  const proj = sqlite.prepare('SELECT style_json, preferences_json, benchmark_json, video_type FROM project').get() as { style_json: string | null; preferences_json: string; benchmark_json: string | null; video_type: string } | undefined;
  // DL-111 (3): only a film that stored preferences gets the block (an older film keeps an empty preamble).
  const videoType = proj?.video_type ?? 'custom';
  const prefs = parsePreferencesJson(proj?.preferences_json ?? null);
  const profile = effectiveProfile(videoType, prefs.profileOverrides);
  const hasPrefs = Object.keys(prefs.fields).length > 0 || prefs.custom.length > 0;
  const scene =
    opts.sceneId === undefined ? undefined : (sqlite.prepare('SELECT style_override_json FROM scene WHERE id = ?').get(opts.sceneId) as { style_override_json: string | null } | undefined);
  const style = styleBlockText(parseStyleBlock(parseJson(proj?.style_json)), parseStyleBlock(parseJson(scene?.style_override_json)));
  return {
    guide: guide === '' ? null : `# Film guide\n\n${guide}`,
    preferences: hasPrefs ? preferencesBlock(resolvePreferences(prefs, inputsFor(profile)), prefs.custom, profile.label) : null,
    benchmark: benchmarkBlock(proj?.benchmark_json),
    filmMd: filmMd === '' ? null : `# Film context\n\n${filmMd}`,
    style: style === null ? null : style,
    profileSummary: [`Video type: ${profile.label}`, ...(profile.structureOptions.length === 0 ? [] : [`Structures: ${profile.structureOptions.join(', ')}`])].join('\n'),
  };
}

/** guide.md + the preferences block (DL-111) + the lessons block (DL-100 (4)) + film.md when present + the style block (the scene override when `sceneId` names a scene) + the instruction. */
export function filmPreamble(project: OpenProject, opts: { sceneId?: string; lessons?: readonly string[] } = {}): string {
  const c = filmContextParts(project, opts.sceneId === undefined ? {} : { sceneId: opts.sceneId });
  const parts = [
    c.guide,
    c.preferences,
    c.benchmark,
    opts.lessons === undefined || opts.lessons.length === 0 ? null : `${LESSONS_HEADING}\n\n${opts.lessons.map((t) => `- ${t}`).join('\n')}`,
    c.filmMd,
    c.style,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return '';
  return [...parts, FILM_GUIDE_INSTRUCTION].join('\n\n');
}
