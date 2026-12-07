// Blocked-reason and quote tooltips (ST-10): `project.next` blockedBy for a disabled start button, `shots.quote` for an enabled one.
import { useEffect, useState } from 'react';
import { quoteLabel } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';

export interface NextItem {
  command: string;
  scope: { type: 'project' | 'scene'; id: string };
  blockedBy?: { stage: string; reason: string } | undefined;
}

/** The plain-words reason `command` is blocked for the scene, or the default when `project.next` has no reason. */
export function blockedReason(next: readonly NextItem[], command: string, sceneId: string, fallback = 'Approve this scene first.'): string {
  return next.find((n) => n.command === command && n.scope.id === sceneId)?.blockedBy?.reason ?? fallback;
}

/** `project.next`, refetched when `version` changes; empty while loading or on failure. */
export function useProjectNext(version: number): NextItem[] {
  const projectId = useKine((s) => s.ui.projectId);
  const [next, setNext] = useState<NextItem[]>([]);
  useEffect(() => {
    if (projectId === null) return;
    let cancelled = false;
    getKine()
      .query('project.next', {}, `project:${projectId}`)
      .then((r) => {
        if (!cancelled) setNext(r.next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, version]);
  return next;
}

/** The `shots.quote` label of a Shots node ("price unknown" when unsourced); null while loading, on failure or with no node. */
export function useShotsQuoteLabel(shotsNodeId: string | null): string | null {
  const projectId = useKine((s) => s.ui.projectId);
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    setLabel(null);
    if (projectId === null || shotsNodeId === null) return;
    let cancelled = false;
    getKine()
      .query('shots.quote', { shotsNodeId }, `project:${projectId}`)
      .then((q) => {
        if (!cancelled) setLabel(quoteLabel(q));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, shotsNodeId]);
  return label;
}

/** The plan reason on a scene's generate action ("Confirm this scene's plan first."), or null when the plan does not block it (V6-T10). */
export function planBlockReason(next: readonly NextItem[], sceneId: string): string | null {
  const b = next.find((n) => n.command === 'shots.generateDrafts' && n.scope.id === sceneId)?.blockedBy;
  return b?.stage === 'plan' ? b.reason : null;
}
