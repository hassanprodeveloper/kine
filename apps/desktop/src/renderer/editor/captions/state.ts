// Transcripts of the editor session (A-E8-3): kept per project id for the life of the page, never saved in the document.
import type { QueryMap } from '@kine/schema';

export type SessionTranscript = QueryMap['transcribe.result']['result']['transcripts'][number];
const byProject = new Map<string, SessionTranscript[]>();

export const getTranscripts = (projectId: string): SessionTranscript[] => byProject.get(projectId) ?? [];
export const setTranscripts = (projectId: string, t: SessionTranscript[]): void => void byProject.set(projectId, t);
