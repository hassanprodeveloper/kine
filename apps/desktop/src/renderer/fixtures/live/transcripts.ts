// E8-T01d: what the stub engine's `transcribe.result` answers: two segments for the asset of the first `editor-film` clip.
import type { EditorProject, QueryMap } from '@kine/schema';

export type FixtureTranscript = QueryMap['transcribe.result']['result']['transcripts'][number];

/** The model catalogue the stub answers (ids, names and sizes of `packages/core/src/transcribe/models.ts`). */
export const FIXTURE_MODELS = [
  { id: 'whisper-tiny', name: 'Tiny', description: 'Fastest, least accurate.', totalBytes: 98_503_872 },
  { id: 'whisper-small', name: 'Small', description: 'Balanced speed and accuracy.', totalBytes: 302_101_039 },
  { id: 'whisper-large-v3-turbo', name: 'Large v3 Turbo', description: 'Most accurate, slowest.', totalBytes: 761_859_026 },
] as const;

/** One transcript per requested asset that is the first clip's asset; others come back empty. */
export function fixtureTranscripts(project: EditorProject | undefined, assetIds: string[]): FixtureTranscript[] {
  const first = project?.tracks.main.elements.find((e) => e.type === 'video');
  const firstAsset = first !== undefined && 'assetId' in first ? first.assetId : undefined;
  return assetIds.map((assetId) => ({
    assetId,
    segments:
      assetId === firstAsset
        ? [
            { text: 'Hello there, welcome to the film.', startMs: 200, endMs: 1600 },
            { text: 'This is Kine.', startMs: 1700, endMs: 2000 },
          ]
        : [],
  }));
}
