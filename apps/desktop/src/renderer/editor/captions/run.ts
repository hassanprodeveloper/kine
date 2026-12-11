// Captions tab logic (E8-T01d, A-E8-3): which assets to transcribe and the labels the panel shows. Pure.
// Language names follow opencut-classic (pinned cf5e79e9) apps/web/src/transcription/languages.ts; see licenses/opencut-classic/README.md.
import type { EditorProject, TRANSCRIBE_LANGUAGES } from '@kine/schema';
import { audibleElements } from '../audio/mix';

export type TranscribeLanguage = (typeof TRANSCRIBE_LANGUAGES)[number];

/** The unique asset ids of the audible elements, in timeline order (A-E5-3: muted, hidden and placeholders never). */
export function transcribeTargets(project: EditorProject): string[] {
  const seen = new Set<string>();
  const items = audibleElements(project)
    .filter((a) => a.element.type === 'video' || a.element.type === 'audio')
    .sort((a, b) => a.element.startTime - b.element.startTime);
  for (const { element } of items) if ('assetId' in element) seen.add(element.assetId);
  return [...seen];
}

const LANGUAGE_NAMES: Record<TranscribeLanguage, string> = {
  auto: 'Auto-detect',
  en: 'English',
  es: 'Spanish',
  it: 'Italian',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
  ru: 'Russian',
  ja: 'Japanese',
  zh: 'Chinese',
};
export const languageName = (id: TranscribeLanguage): string => LANGUAGE_NAMES[id];

/** "483.0 MB" or "1.6 GB", one decimal. */
export function sizeLabel(totalBytes: number): string {
  return totalBytes >= 1e9 ? `${(totalBytes / 1e9).toFixed(1)} GB` : `${(totalBytes / 1e6).toFixed(1)} MB`;
}
export const modelLabel = (m: { name: string; totalBytes: number }): string => `${m.name} · ${sizeLabel(m.totalBytes)}`;

/** Source time as m:ss. */
export function clockLabel(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Upstream transcription/diagnostics.ts text for a timeline with nothing to transcribe. */
export const NO_AUDIO_TEXT = 'No audio detected. Add a clip with audio to the timeline first.';
