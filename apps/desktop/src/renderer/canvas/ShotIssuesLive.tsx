// DL-124: the Issues section of a shot video card's inspector: every issue of the shot in full (pre-flight, Check, failed
// start/end frames, the stale chain with Regenerate and Dismiss) and the Check button. Nothing runs on open (DL-50).
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { getKine } from '../kine';
import { useKine, type KineState } from '../store';
import { CheckView, selectCardView, slotOf, useShotPreflight } from '../cards/GenerationCard';
import { collectShotIssues, IssuesList, runShotCheck, useShotSession } from '../cards/shot-issues';
import { InspectorSection } from './design/Inspector';

export function ShotIssuesLive({ cardId }: { cardId: string }) {
  const v = useKine(
    useShallow((s: KineState) => {
      const c = selectCardView(s, cardId);
      return { kind: c.kind, shotKey: c.shotKey, projectId: c.projectId, staleChain: c.staleChain === true, startCard: c.startCard ?? '', endCard: c.endCard ?? '' };
    }),
  );
  const start = useKine(useShallow((s: KineState) => slotOf(s, v.startCard)));
  const end = useKine(useShallow((s: KineState) => slotOf(s, v.endCard)));
  const on = v.kind === 'shot_video' && v.shotKey !== '';
  const preflight = useShotPreflight(v.shotKey, v.projectId, on);
  const session = useShotSession(v.shotKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!on) return null;
  const stream = `project:${v.projectId}` as const;
  const run = (work: () => Promise<unknown>): void => {
    setBusy(true);
    setError(null);
    work()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const issues = collectShotIssues({ preflight, check: session.checkResult, start, end, staleChain: v.staleChain, slotError: session.slotError });
  return (
    <InspectorSection title="Issues">
      <div data-testid="shot-issues">
        <IssuesList
          issues={issues}
          busy={busy}
          onRegenerate={() => run(() => getKine().command('card.generate', { cardId }, stream))}
          onDismiss={() => run(() => getKine().command('shot.dismissStaleChain', { shotId: v.shotKey }, stream))}
        />
        {error === null ? null : (
          <div className="caption" role="alert">
            {error}
          </div>
        )}
        <CheckView busy={session.checkBusy} result={session.checkResult} error={session.checkError} onCheck={() => void runShotCheck(getKine(), v.shotKey, v.projectId)} />
      </div>
    </InspectorSection>
  );
}
