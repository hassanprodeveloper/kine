// Subtitle file dispatch (E8-T02a). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/subtitles/parse.ts; behaviour unchanged.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { parseAss } from './ass';
import { parseSrt } from './srt';
import type { ParseSubtitleResult } from './types';
export type { ParseSubtitleResult, SubtitleCue } from './types';

export function parseSubtitleFile({ fileName, input }: { fileName: string; input: string }): ParseSubtitleResult {
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  switch (extension) {
    case 'srt':
      return parseSrt({ input });
    case 'ass':
      return parseAss({ input });
    default:
      throw new Error('Unsupported subtitle format');
  }
}
