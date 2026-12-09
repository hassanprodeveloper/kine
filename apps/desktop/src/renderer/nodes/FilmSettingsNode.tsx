// Film settings node (DL-132, A-U12-1/4): the film-level settings (brief, preferences, style, credits, director review,
// guide, film context, lessons) as a summary row and a kit button each. Renderer-only: no ports, no edges, not stored.
// `data = { id }` only (13 §8). C7: below 40% zoom the node renders its header only.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { FilmBrief, QueryMap } from '@kine/schema';
import type { Node, NodeProps } from '@xyflow/react';
import { getKine } from '../kine';
import { GuideDialog } from './GuideDialog';
import { BrainDialog, brainRowText, type BrainOptions } from './BrainDialog';
import { FilmContextDialog } from './FilmContextDialog';
import { PreferencesDialog } from './PreferencesDialog';
import { StyleDialog, styleLabel } from './StyleDialog';
import { CreditsDialog } from './CreditsDialog';
import { DirectorReviewDialog, openReviewTarget } from './DirectorReviewDialog';
import { LessonsPanel } from '../lessons/LessonsPanel';
import { NewFilmDialog } from '../home/NewFilmDialog';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal } from '../ui/kit';
import { useKine } from '../store';
import { useLowDetail } from '../canvas/live/lod';
import { FilmSettingsNodeView } from '../canvas/design/FilmSettingsNodeView';
import type { LessonItem } from '../lessons/SuggestedLessons';
import type { KineState } from '../store';

/** Lesson rows of the store as one string, so the node re-renders only when a lesson changes. */
export function lessonsKeyOf(s: Pick<KineState, 'entities'>): string {
  return JSON.stringify(Object.entries(s.entities['lessons'] ?? {}).map(([id, r]) => ({ ...(r as object), id })));
}

/** The lessons panel items (newest first) from {@link lessonsKeyOf}. */
export function lessonItems(key: string): LessonItem[] {
  const rows = JSON.parse(key) as Record<string, unknown>[];
  return rows
    .map((r) => ({
      id: r['id'], text: r['text'], status: r['status'], category: r['category'], scopeKind: r['scope_kind'], scopeId: r['scope_id'] ?? null,
      modelId: r['model_id'] ?? null, cardKind: r['card_kind'] ?? null, evidenceCount: r['evidence_count'], appliedCount: r['applied_count'],
      regressCount: r['regress_count'], createdAt: r['created_at'], updatedAt: r['updated_at'], lastAppliedAt: r['last_applied_at'] ?? null,
    }) as LessonItem)
    .sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
}

type FilmSettingsFlowNode = Node<{ id: string }>;
type Entity = Record<string, unknown>;

export default memo(function FilmSettingsNode({ data, selected }: NodeProps<FilmSettingsFlowNode>) {
  const projectId = useKine((s) => s.ui.projectId);
  const lod = useLowDetail();
  const brief = useKine((s) => {
    const p = Object.values(s.entities['project'] ?? {})[0] as { brief?: FilmBrief | null } | undefined;
    return p?.brief ?? null;
  });
  const stream = `project:${projectId ?? ''}` as const;
  const [editing, setEditing] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [directorOpen, setDirectorOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [lessonsOpen, setLessonsOpen] = useState(false);
  const [brainOpen, setBrainOpen] = useState(false);
  // The brain (FB1-T03, DL-134): fetched on mount and after Save (A-FB1-T03-2: the store folds no `brain.updated` event yet).
  const [brainState, setBrainState] = useState<QueryMap['brain.state']['result'] | null>(null);
  const brain = brainState?.brain ?? null;
  const [brainOptions, setBrainOptions] = useState<BrainOptions | null>(null);
  const refetchBrain = (): void => {
    getKine()
      .query('brain.state', {}, stream)
      .then(setBrainState, () => undefined);
  };
  // FB2-T05: `brain.updated` lands in the store's `brain[projectId]`; every change of that entry refetches (replaces A-FB1-T03-2's mount/Save-only refetch).
  const brainEntry = useKine((st) => JSON.stringify(st.entities['brain']?.[projectId ?? ''] ?? null));
  useEffect(refetchBrain, [projectId, brainEntry]);
  useEffect(() => {
    getKine()
      .query('brain.options', {})
      .then(setBrainOptions, () => undefined);
  }, []);
  // The style lock and the profile label (A-U12-4): refetched on mount and after the Style and Preferences dialogs.
  const [prefs, setPrefs] = useState<QueryMap['project.preferences']['result'] | null>(null);
  const refetchPrefs = (): void => {
    getKine()
      .query('project.preferences', {}, stream)
      .then(setPrefs, () => undefined);
  };
  useEffect(refetchPrefs, [projectId]);
  // Credits, last review and film context: fetched on mount and again when their dialog closes.
  const [credits, setCredits] = useState<QueryMap['credits.ledger']['result'] | null>(null);
  const refetchCredits = (): void => {
    getKine()
      .query('credits.ledger', {}, stream)
      .then(setCredits, () => undefined);
  };
  useEffect(refetchCredits, [projectId]);
  const [review, setReview] = useState<QueryMap['director.lastReview']['result'] | null>(null);
  const refetchReview = (): void => {
    getKine()
      .query('director.lastReview', {}, stream)
      .then(setReview, () => undefined);
  };
  useEffect(refetchReview, [projectId]);
  const [context, setContext] = useState<QueryMap['film.context']['result'] | null>(null);
  const refetchContext = (): void => {
    getKine()
      .query('film.context', {}, stream)
      .then(setContext, () => undefined);
  };
  useEffect(refetchContext, [projectId]);
  // The guide (S18-T06, A-102): refetched on mount, when film.updateGuide resolves and when a film.writeGuide run changes.
  const [guide, setGuide] = useState<QueryMap['film.guide']['result'] | null>(null);
  const writeRuns = useKine((s) =>
    Object.values(s.entities['llmRuns'] ?? {})
      .filter((r) => (r as Entity)['step'] === 'film.writeGuide')
      .map((r) => `${String((r as Entity)['status'])}:${String((r as Entity)['finished_at'])}`)
      .join(','),
  );
  const refetchGuide = (): Promise<void> =>
    getKine()
      .query('film.guide', {}, stream)
      .then(setGuide, () => undefined);
  useEffect(() => {
    void refetchGuide();
  }, [projectId, writeRuns]);
  const writing = guide?.state === 'writing';
  const guideLabel = guide?.state === 'ready' ? 'Guide: Ready' : writing ? 'Guide: Writing…' : 'Guide: Basic';
  const saveGuide = async (markdown: string): Promise<void> => {
    await getKine().command('film.updateGuide', { markdown });
    await refetchGuide();
  };
  // Lessons (DL-100, V13-T04): read from the project stream, so the count follows every lesson write.
  const lessonsKey = useKine((st) => lessonsKeyOf(st));
  const lessons = useMemo(() => lessonItems(lessonsKey), [lessonsKey]);
  const proposedCount = lessons.filter((l) => l.status === 'proposed').length;
  const [pending, setPending] = useState<FilmBrief | null>(null);
  const nodeRef = useRef<HTMLDivElement>(null);
  // The Edit brief dialog that opened the confirm is already gone, so focus goes back to the node's Edit brief button (G1).
  const closePending = (): void => {
    setPending(null);
    requestAnimationFrame(() => {
      const open = Array.from(nodeRef.current?.querySelectorAll('button') ?? []).find((b) => b.textContent === 'Edit brief');
      open?.focus();
    });
  };
  const send = (next: FilmBrief, applyStyle: boolean): void => {
    closePending();
    void getKine().command('film.updateBrief', { brief: next, applyStyle });
  };
  const save = (next: FilmBrief): void => {
    setEditing(false);
    // The confirm shows only when the style changed (DL-97 (3)); a film with no brief has no style to compare.
    if (brief !== null && (next.style !== brief.style || (next.styleCustom ?? '') !== (brief.styleCustom ?? ''))) setPending(next);
    else send(next, false);
  };
  const entries = credits?.entries.length ?? 0;
  const fixes = review?.review.fixes.length ?? 0;
  return (
    <div ref={nodeRef} data-testid="film-settings-node" data-node-id={data.id}>
      <FilmSettingsNodeView
        selected={selected === true}
        lod={lod}
        brief={brief === null ? 'Brief: Empty' : 'Brief: Set'}
        preferences={prefs === null ? null : prefs.profile.label}
        style={styleLabel(prefs?.styleLock ?? null)}
        credits={entries === 0 ? 'Credits: None' : `Credits: ${entries} ${entries === 1 ? 'entry' : 'entries'}`}
        review={review === null ? 'Review: Not run' : `Review: ${fixes} ${fixes === 1 ? 'fix' : 'fixes'}`}
        guide={{ label: guideLabel, writing }}
        context={context === null ? 'Context: None' : `Context: rev ${context.rev}`}
        lessons={{ total: lessons.length, proposed: proposedCount }}
        brain={brainState === null || brainOptions === null ? null : brainRowText(brainState.brain, brainOptions, brainState.session)}
        onEditBrief={() => setEditing(true)}
        onPreferences={() => setPrefsOpen(true)}
        onStyle={() => setStyleOpen(true)}
        onCredits={() => setCreditsOpen(true)}
        onDirectorReview={() => setDirectorOpen(true)}
        onGuide={() => setGuideOpen(true)}
        onFilmContext={() => setContextOpen(true)}
        onLessons={() => setLessonsOpen(true)}
        onBrain={() => setBrainOpen(true)}
      />
      {lessonsOpen ? <LessonsPanel lessons={lessons} stream={stream} onChanged={() => undefined} onClose={() => setLessonsOpen(false)} /> : null}
      {brainOpen && brain !== null && brainOptions !== null ? (
        <BrainDialog mode="film" brain={brain} options={brainOptions} state={brainState ?? undefined} onReset={refetchBrain} onSaved={() => { setBrainOpen(false); refetchBrain(); }} onClose={() => setBrainOpen(false)} />
      ) : null}
      {guideOpen ? <GuideDialog markdown={guide?.markdown ?? ''} writing={writing} onSave={saveGuide} onClose={() => setGuideOpen(false)} /> : null}
      {contextOpen ? <FilmContextDialog stream={stream} onClose={() => { setContextOpen(false); refetchContext(); }} /> : null}
      {styleOpen ? <StyleDialog onChanged={refetchPrefs} onClose={() => { setStyleOpen(false); refetchPrefs(); }} /> : null}
      {creditsOpen ? <CreditsDialog onClose={() => { setCreditsOpen(false); refetchCredits(); }} /> : null}
      {directorOpen ? <DirectorReviewDialog onClose={() => { setDirectorOpen(false); refetchReview(); }} onOpen={openReviewTarget} /> : null}
      {prefsOpen ? <PreferencesDialog onClose={() => { setPrefsOpen(false); refetchPrefs(); }} /> : null}
      {editing ? <NewFilmDialog videoModels={[]} edit={{ brief }} onSave={save} onClose={() => setEditing(false)} /> : null}
      {pending !== null ? (
        <Modal isOpen isDismissable onOpenChange={(open) => { if (!open) closePending(); }}>
          <Dialog role="alertdialog">
            <Heading slot="title">Apply the new style to the film's look?</Heading>
            <DialogBody>
              <p>The style changed. Apply it to the film's look, or keep the look you have.</p>
            </DialogBody>
            <DialogFooter>
              <Button variant="quiet" onPress={() => send(pending, false)}>
                Keep look
              </Button>
              <Button variant="primary" onPress={() => send(pending, true)}>
                Apply
              </Button>
            </DialogFooter>
          </Dialog>
        </Modal>
      ) : null}
    </div>
  );
});
