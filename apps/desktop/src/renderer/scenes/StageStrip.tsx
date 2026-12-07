// Stage strip (ST-09, A-11): one chip per workflow stage from `project.stages`, with a warning badge for `needs_review`.
// Not drawn in the handoff: built from `k-badge` and `k-mini` like the scene facts row.
import { useEffect, useState } from 'react';
import type { StageStatus } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';

export interface StageItem {
  stage: string;
  scope: 'project' | 'scene' | 'shot';
  status: StageStatus | 'not_started';
  total: number;
  counts: Partial<Record<StageStatus, number>>;
}

const STATUS_LABELS: Record<StageItem['status'], string> = {
  not_started: 'Not started',
  draft: 'Draft',
  awaiting_confirmation: 'Awaiting confirmation',
  confirmed: 'Confirmed',
  generating: 'Generating',
  failed: 'Failed',
  needs_review: 'Needs review',
  skipped: 'Skipped',
};

export const stageStatusLabel = (s: StageItem['status']): string => STATUS_LABELS[s];

const stageName = (stage: string): string => {
  const t = stage.replace(/[_-]/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const badgeClass = (s: StageItem['status']): string =>
  s === 'needs_review' ? 'k-badge k-badge--warning' : s === 'confirmed' ? 'k-badge k-badge--success' : s === 'failed' ? 'k-badge k-badge--danger' : 'k-badge';

export function StageStrip({ stages }: { stages: readonly StageItem[] }) {
  if (stages.length === 0) return null;
  return (
    <div className="k-section" data-scene="stage-strip">
      <div className="k-overline">Stages</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--spacing-2)' }}>
        {stages.map((s) => (
          <span key={`${s.scope}:${s.stage}`} className={badgeClass(s.status)} data-stage-status={s.status}>
            {stageName(s.stage)} · {stageStatusLabel(s.status)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** `project.stages`, refetched when `version` changes (after a reopen); empty while loading or on failure. */
export function useProjectStages(version: number): StageItem[] {
  const projectId = useKine((s) => s.ui.projectId);
  const [stages, setStages] = useState<StageItem[]>([]);
  useEffect(() => {
    if (projectId === null) return;
    let cancelled = false;
    getKine()
      .query('project.stages', {}, `project:${projectId}`)
      .then((r) => {
        if (!cancelled) setStages(r.stages);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, version]);
  return stages;
}
