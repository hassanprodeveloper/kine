// Caption chunking (E8-T02a, A-E8-5). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/transcription/{caption,caption-defaults,types}.ts; behaviour unchanged.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
export const DEFAULT_WORDS_PER_CAPTION = 3;
export const MIN_CAPTION_DURATION_SECONDS = 0.8;

/** Seconds on the timeline. */
export interface TranscriptionSegment {
  text: string;
  start: number;
  end: number;
}

export interface CaptionChunk {
  text: string;
  startTime: number;
  duration: number;
}

export function buildCaptionChunks(
  segments: readonly TranscriptionSegment[],
  { wordsPerChunk = DEFAULT_WORDS_PER_CAPTION, minDuration = MIN_CAPTION_DURATION_SECONDS }: { wordsPerChunk?: number; minDuration?: number } = {},
): CaptionChunk[] {
  const captions: CaptionChunk[] = [];
  let globalEndTime = 0;
  for (const segment of segments) {
    const words = segment.text.trim().split(/\s+/);
    if (words.length === 0 || (words.length === 1 && words[0] === '')) continue;
    const wordsPerSecond = words.length / (segment.end - segment.start);
    const chunks: string[] = [];
    for (let i = 0; i < words.length; i += wordsPerChunk) chunks.push(words.slice(i, i + wordsPerChunk).join(' '));
    let chunkStartTime = segment.start;
    for (const chunk of chunks) {
      const chunkWords = chunk.split(/\s+/).length;
      const chunkDuration = Math.max(minDuration, chunkWords / wordsPerSecond);
      const adjustedStartTime = Math.max(chunkStartTime, globalEndTime);
      captions.push({ text: chunk, startTime: adjustedStartTime, duration: chunkDuration });
      globalEndTime = adjustedStartTime + chunkDuration;
      chunkStartTime += chunkDuration;
    }
  }
  return captions;
}
