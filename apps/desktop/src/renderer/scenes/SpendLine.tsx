// Scene spend totals (U18, A-16): provider-reported usage from `spend.summary`; nothing is estimated (DL-17).
// Not drawn in the handoff: a `k-section` with an overline, like the stage strip.
import { useEffect, useState } from 'react';
import type { SpendSummaryResult } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';

export function spendText(s: SpendSummaryResult): string {
  const parts = [
    ...(['tokens', 'images', 'seconds'] as const).flatMap((u) => (s.units[u] === undefined ? [] : [`${s.units[u]} ${u}`])),
    ...s.costs.map((c) => `${c.amount} ${c.currency}`),
  ];
  return parts.length === 0 ? 'No usage reported' : parts.join(' · ');
}

export function SpendLine({ spend }: { spend: SpendSummaryResult | null }) {
  if (spend === null) return null;
  return (
    <div className="k-section" data-scene="spend">
      <div className="k-overline">Usage</div>
      <div>{spendText(spend)}</div>
    </div>
  );
}

/** `spend.summary` for the scene; null while loading or on failure. */
export function useSceneSpend(sceneId: string): SpendSummaryResult | null {
  const projectId = useKine((s) => s.ui.projectId);
  const [spend, setSpend] = useState<SpendSummaryResult | null>(null);
  useEffect(() => {
    if (projectId === null) return;
    let cancelled = false;
    getKine()
      .query('spend.summary', { scope: 'scene', id: sceneId }, `project:${projectId}`)
      .then((r) => {
        if (!cancelled) setSpend(r);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, sceneId]);
  return spend;
}
