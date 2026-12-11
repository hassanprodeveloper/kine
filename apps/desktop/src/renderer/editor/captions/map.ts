// Source-to-timeline mapping (E8-T02a, A-E8-5): transcripts in source time become timeline segments in seconds.
// No upstream counterpart (upstream transcribes a mixdown); the inverse of A-E5-6.
import { msToTicks, ticksToSeconds, type EditorElement } from '@kine/schema';
import type { EditorProject } from '@kine/schema';
import { audibleElements } from '../audio/mix';
import type { TranscriptionSegment } from './chunk';

/** The shape of E8-T01c's `transcribe.result`. */
export interface AssetTranscript {
  assetId: string;
  segments: { text: string; startMs: number; endMs: number }[];
}

type Retimed = Extract<EditorElement, { type: 'video' | 'audio' }>;

export function mapTranscripts(project: EditorProject, transcripts: readonly AssetTranscript[]): TranscriptionSegment[] {
  const byAsset = new Map(transcripts.map((t) => [t.assetId, t.segments]));
  const out: { seg: TranscriptionSegment; order: number }[] = [];
  audibleElements(project).forEach(({ element }, order) => {
    if (element.type !== 'video' && element.type !== 'audio') return;
    const segments = byAsset.get((element as Retimed).assetId);
    if (segments === undefined) return;
    const rate = (element as Retimed).retime?.rate ?? 1;
    const from = element.startTime;
    const to = element.startTime + element.duration;
    for (const s of segments) {
      const start = Math.max(from, from + (msToTicks(s.startMs) - element.trimStart) / rate);
      const end = Math.min(to, from + (msToTicks(s.endMs) - element.trimStart) / rate);
      if (end <= start) continue;
      out.push({ seg: { text: s.text, start: ticksToSeconds(start), end: ticksToSeconds(end) }, order });
    }
  });
  return out.sort((a, b) => a.seg.start - b.seg.start || a.order - b.order).map((o) => o.seg);
}
