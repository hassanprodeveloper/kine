// DL-124: the Issues section of a shot video card's inspector: every issue of the shot in full (pre-flight, Check, failed
// start/end frames, the stale chain with Regenerate and Dismiss) and the Check button. Nothing runs on open (DL-50).
import { useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { getKine } from '../kine';
import { useKine, type KineState } from '../store';
import { CheckView, selectCardView, slotOf, useShotPreflight } from '../cards/GenerationCard';
import { collectShotIssues, IssuesList, markFixed, OverrideConfirm, replaceOverride, runShotCheck, unmarkFixed, useShotSession, type ClaudeIssue, type ShotIssue } from '../cards/shot-issues';
import { toast } from '../ui/Toast';
import { sendHistory } from './RootCanvas';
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
  const [fixBusy, setFixBusy] = useState(false);
  const [fixError, setFixError] = useState<string | null>(null);
  const [unresolved, setUnresolved] = useState<readonly { message: string; reason: string }[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [replaceBusy, setReplaceBusy] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const llm = useKine((s: KineState) => s.app.llm);
  if (!on) return null;
  const stream = `project:${v.projectId}` as const;
  const run = (work: () => Promise<unknown>): void => {
    setBusy(true);
    setError(null);
    work()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const issues = collectShotIssues({ preflight, check: session.checkResult, start, end, staleChain: v.staleChain, slotError: session.slotError, fixedChecks: session.fixedChecks });
  // DL-131 (3): one press fixes one issue or every fixable issue; Claude runs only on this press (DL-50).
  const fix = (list: readonly ClaudeIssue[]): void => {
    if (list.length === 0 || fixBusy) return;
    setFixBusy(true);
    setFixError(null);
    setUnresolved([]);
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    getKine()
      .command('shot.fixIssues', { shotId: v.shotKey, issues: [...list] }, stream)
      .then((r) => {
        const res = r as { changedFields: string[]; unresolved: { message: string; reason: string }[]; overrideProposal?: string | null };
        setUnresolved(res.unresolved);
        // DL-131 (4): the proposal for a custom prompt is applied only after the confirm.
        if (typeof res.overrideProposal === 'string' && res.overrideProposal !== '') {
          setReplaceError(null);
          setPending(res.overrideProposal);
        }
        const left = new Set(res.unresolved.map((u) => u.message));
        const fixed = list.filter((f) => !left.has(f.message));
        if (res.changedFields.length === 0 || fixed.length === 0) return;
        markFixed(v.shotKey, fixed);
        toast({
          title: `Fixed ${fixed.length} ${fixed.length === 1 ? 'issue' : 'issues'}`,
          action: { label: 'Undo', onAction: () => void sendHistory((t, p, st) => getKine().command(t, p, st), v.projectId, 'undo').then(() => unmarkFixed(v.shotKey, fixed)) },
        });
      })
      .catch((err: unknown) => setFixError(err instanceof Error ? err.message : String(err)))
      .finally(() => setFixBusy(false));
  };
  const closeConfirm = (): void => {
    setPending(null);
    setReplaceError(null);
    const back = opener.current;
    // The Fix button was disabled while Claude ran, so the browser's own restore has nothing to return to.
    setTimeout(() => {
      const target = back !== null && back.isConnected ? back : document.querySelector<HTMLElement>('[data-testid="shot-issues"] button:not([disabled])');
      target?.focus();
    }, 0);
  };
  const replace = (): void => {
    if (pending === null || replaceBusy) return;
    setReplaceBusy(true);
    setReplaceError(null);
    void replaceOverride((shotId, prompt) => getKine().command('shot.update', { shotId, prompt }, stream), v.shotKey, pending).then((r) => {
      setReplaceBusy(false);
      if ('error' in r) setReplaceError(r.error);
      else closeConfirm();
    });
  };
  const fixOne = (i: ShotIssue): void => fix(i.fix === undefined ? [] : [i.fix]);
  const fixAll = (): void => fix(issues.flatMap((i) => (i.fix === undefined ? [] : [i.fix])));
  return (
    <InspectorSection title="Issues">
      <div data-testid="shot-issues">
        <IssuesList
          issues={issues}
          busy={busy}
          onRegenerate={() => run(() => getKine().command('card.generate', { cardId }, stream))}
          onDismiss={() => run(() => getKine().command('shot.dismissStaleChain', { shotId: v.shotKey }, stream))}
          onFix={fixOne}
          onFixAll={fixAll}
          fixBusy={fixBusy}
          unavailable={llm !== null && !llm.installed}
        />
        {fixError === null ? null : (
          <div className="caption" role="alert">
            {fixError}
          </div>
        )}
        {unresolved.map((u) => (
          <div key={u.message} className="caption">
            {u.message}: {u.reason}
          </div>
        ))}
        {session.fixNote ? <div className="caption">Press Check to confirm</div> : null}
        {error === null ? null : (
          <div className="caption" role="alert">
            {error}
          </div>
        )}
        <CheckView busy={session.checkBusy} result={session.checkResult} error={session.checkError} onCheck={() => void runShotCheck(getKine(), v.shotKey, v.projectId)} />
      </div>
      {pending === null ? null : <OverrideConfirm proposal={pending} busy={replaceBusy} error={replaceError} onCancel={closeConfirm} onReplace={replace} />}
    </InspectorSection>
  );
}
