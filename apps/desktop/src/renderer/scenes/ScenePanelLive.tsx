// The live scene panel (W17, R1): `R/scenes/design/ScenePanel.tsx` fed by `scene.detail` for the selected scene, read-only.
// Approve opens the confirmation (R3, `ui.approveSceneId`) and Confirm sends `scene.approve` (W19); Generate videos sends
// `scene.generateVideos` once and focuses the existing Shots node on a second press (W20, C5); Edit with Claude (W18, R2, A-34) sends `scene.editWithClaude` and `scene.undoEdit`, its draft in `ui.sceneEditDraft`; the panel closes with `select(null)`.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SceneDetailResult, SceneEditsResult, SceneSubjectUse } from '@kine/schema';
import { Icon, type IconKey } from '../shell/icons';
import { requestLook } from '../sheets/ElementPanelLive';
import { imageUrl } from '../cards/GenerationCard';
import { getKine } from '../kine';
import { focusNode } from '../canvas/live/focus';
import { kineStore, select, setApproveScene, setSceneEditDraft, useKine } from '../store';
import { previewRuns } from '../nodes/script/preview';
import { SkillPicker } from '../skills/SkillPicker';
import type { SkillScope } from '../skills/useSkillSelection';
import { ApproveSceneDialog } from './design/ApproveSceneDialog';
import { ReopenSceneDialog } from './design/ReopenSceneDialog';
import { StageStrip, useProjectStages } from './StageStrip';
import { SpendLine, useSceneSpend } from './SpendLine';
import { FixRoundSection } from './FixRound';
import { PackSection } from './PackPreview';
import { blockedReason, planBlockReason, useProjectNext, useShotsQuoteLabel } from './blocked';
import { BibleTab } from './BibleTab';
import { PlanTab } from './PlanTab';
import { SoundTab } from './SoundTab';
import { SceneEditForm, durationText } from './SceneEditForm';
import { ScenePanel, type ScenePanelTab, type SceneAsset, type SceneEditExchange, type SceneTextRun } from './design/ScenePanel';

/** Where a scene's skill selections live (11 §5, Q21): target = the scene id, step `scene.splitShots` or `scene.edit`. */
export const sceneSkillScope = (projectId: string, sceneId: string, stepId: 'scene.splitShots' | 'scene.edit'): SkillScope => ({ projectId, targetId: sceneId, stepId });

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** "S05". */
export const sceneNumber = (n: number): string => `S${pad2(n)}`;

/** "1:05" from seconds, as the reference writes durations. */
export function clock(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
}

/**
 * Re-query key of one scene's detail: the scene row, its shots' status and approval, and the number of takes. These are what
 * the engine's row status and the panel text read (04 §6); a string, so unrelated store updates keep the selected value.
 */
export function sceneDetailKey(entities: Record<string, Record<string, unknown> | undefined>, sceneId: string): string {
  const shots = Object.values(entities['shots'] ?? {}) as { scene_id?: string; status?: string; approved_at?: number | null }[];
  const own = shots.filter((s) => s.scene_id === sceneId).map((s) => `${s.status ?? ''}:${s.approved_at ?? ''}`);
  return JSON.stringify([entities['scenes']?.[sceneId] ?? null, own, Object.keys(entities['takes'] ?? {}).length]);
}

/** `scene.detail` of one scene, refetched when its key changes; null while loading or when the query fails. */
export function useSceneDetail(sceneId: string, version = 0): SceneDetailResult | null {
  const projectId = useKine((s) => s.ui.projectId);
  const key = useKine((s) => sceneDetailKey(s.entities, sceneId));
  const [detail, setDetail] = useState<{ sceneId: string; value: SceneDetailResult } | null>(null);
  useEffect(() => {
    if (projectId === null || sceneId === '') return;
    let cancelled = false;
    getKine()
      .query('scene.detail', { sceneId }, `project:${projectId}`)
      .then((value) => {
        if (!cancelled) setDetail({ sceneId, value });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, sceneId, key, version]);
  return detail?.sceneId === sceneId ? detail.value : null;
}

/** `scene.edits` of one scene (A-34), refetched when `version` changes (after Send or Undo); empty while loading. */
export function useSceneEdits(sceneId: string, version: number): SceneEditsResult['edits'] {
  const projectId = useKine((s) => s.ui.projectId);
  const [state, setState] = useState<{ sceneId: string; edits: SceneEditsResult['edits'] } | null>(null);
  useEffect(() => {
    if (projectId === null || sceneId === '') return;
    let cancelled = false;
    getKine()
      .query('scene.edits', { sceneId }, `project:${projectId}`)
      .then((r) => {
        if (!cancelled) setState({ sceneId, edits: r.edits });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, sceneId, version]);
  return state?.sceneId === sceneId ? state.edits : [];
}

const CHANGE_LABELS: Record<string, string> = { slugline: 'Scene text', summary: 'Scene text', location: 'Location', characters: 'Characters', looks: 'Looks' };

/** The chips of one exchange: stored field names as labels ("slugline" and "summary" are both "Scene text"), once each; other strings as stored. */
export function changeChips(changed: readonly string[]): string[] {
  return [...new Set(changed.map((c) => CHANGE_LABELS[c] ?? c))];
}

/** The panel's exchanges from the stored ones. */
export function toExchanges(edits: SceneEditsResult['edits']): SceneEditExchange[] {
  return edits.map((e) => ({ id: e.editId, request: e.request, reply: e.reply, changed: changeChips(e.changed), undone: e.undone }));
}

export interface EditFlow {
  send(): Promise<void>;
  undo(editId: string): Promise<void>;
}

/**
 * Edit with Claude of one scene (W18, R2). Send sends the trimmed draft as one `scene.editWithClaude` (an empty draft sends
 * nothing; a press while one is in flight sends nothing) and clears the draft once it succeeded; Undo sends `scene.undoEdit`.
 * `done` runs after either settles OK so the exchanges are read again. A refusal is not drawn (no source shows one, A-34).
 */
export function editFlow(
  sceneId: string,
  send: (type: 'scene.editWithClaude' | 'scene.undoEdit', payload: Record<string, string>) => Promise<unknown>,
  draft: () => string,
  done: () => void,
): EditFlow {
  let pending = false;
  const guard = async (fn: () => Promise<void>): Promise<void> => {
    if (pending) return;
    pending = true;
    try {
      await fn();
    } catch {
      // kept as is: the draft stays and nothing is shown
    } finally {
      pending = false;
    }
  };
  return {
    send: () =>
      guard(async () => {
        const request = draft().trim();
        if (request === '') return;
        await send('scene.editWithClaude', { sceneId, request });
        setSceneEditDraft(null);
        done();
      }),
    undo: (editId) =>
      guard(async () => {
        await send('scene.undoEdit', { sceneId, editId });
        done();
      }),
  };
}

function asset(projectId: string, subject: SceneSubjectUse, sub: string, kindGlyph: IconKey): SceneAsset {
  const look = subject.lookUsed;
  const locked = look?.lockedAssetId ?? null;
  const preview = look?.previewAssetId ?? null;
  // DL-89: a sized `k-thumb` box always; the image covers it, or the kind glyph and "No sheet" stand in (A-92).
  const box = { width: '100%', height: 84, flexDirection: 'column', gap: 4 } as const; // kine-allow: DL-89 sized box (A-92)
  return {
    id: subject.subjectId,
    name: subject.name,
    sub: look === null ? sub : `${look.name}${locked !== null ? ' · Locked' : ''}`,
    look: '',
    locked: false,
    image:
      preview === null ? (
        <div className="k-thumb" style={box} data-testid="scene-asset-empty">
          <Icon name={kindGlyph} size={16} />
          <span style={{ position: 'static', color: 'var(--text-muted)', textShadow: 'none' }}>No sheet</span>
        </div>
      ) : (
        <div className="k-thumb" style={box} data-testid="scene-asset-thumb">
          <img src={imageUrl(projectId, preview)} alt="" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} />
        </div>
      ),
    onOpen: () => {
      if (look !== null) requestLook(look.lookId);
      select({ kind: 'element', id: subject.subjectId });
    },
  };
}

/** Facts row of the panel: "1:05 estimated", "3 characters", "Open water" (a missing value is left out). */
export function sceneFacts(d: SceneDetailResult): string[] {
  const facts: string[] = [];
  if (d.estDurationSec !== null) facts.push(`${clock(d.estDurationSec)} estimated`);
  facts.push(`${d.characterCount} ${d.characterCount === 1 ? 'character' : 'characters'}`);
  if (d.location !== null) facts.push(d.location.name);
  return facts;
}

/** The film look line: a scene override lists its fields, else the film default (reference text). */
export function filmLookText(look: SceneDetailResult['filmLook']): string {
  if (!look.overridden) return 'Film default';
  const parts = [look.filmLook, look.lens, look.lighting, look.palette, look.freeText].filter((p): p is string => p !== null && p.trim() !== '');
  return parts.length === 0 ? 'Film default' : parts.join(' · ');
}

/** The panel heading: "S05 · <slugline>". A scene has no name column (U29), so its slugline stands in for the name. */
export function sceneHeading(d: SceneDetailResult): string {
  return `${sceneNumber(d.number)} · ${d.name === null || d.name.trim() === '' ? 'Untitled scene' : d.name}`;
}

/** What the approve confirmation does (R3): Approve opens it and sends nothing; Confirm sends one `scene.approve`; Cancel sends nothing. */
export interface ApproveFlow {
  open(): void;
  cancel(): void;
  confirm(): Promise<void>;
}

/**
 * The approve flow of one scene over the store's `ui.approveSceneId` and a `scene.approve` sender. Confirm closes the
 * confirmation once the command settles, and a second Confirm while one is in flight sends nothing.
 */
export function approveFlow(sceneId: string, send: (sceneId: string) => Promise<unknown>): ApproveFlow {
  let pending = false;
  return {
    open: () => setApproveScene(sceneId),
    cancel: () => setApproveScene(null),
    async confirm() {
      if (pending) return;
      pending = true;
      try {
        await send(sceneId);
      } catch {
        // A refusal is not shown: no source draws an error line in the panel or the dialog (reported as Unspecified).
      } finally {
        pending = false;
        setApproveScene(null);
      }
    },
  };
}

/** Reopen (ST-09): Confirm sends one `scene.reopen`; a refusal changes nothing; `done` runs after it settles OK so stages are read again. */
export function reopenFlow(sceneId: string, send: (sceneId: string) => Promise<unknown>, done: () => void): () => Promise<void> {
  let pending = false;
  return async () => {
    if (pending) return;
    pending = true;
    try {
      await send(sceneId);
      done();
    } catch {
      // not shown: no source draws a refusal line (A-11)
    } finally {
      pending = false;
    }
  };
}

/**
 * Generate videos of one scene (W20, C5, R5). With no Shots node it sends one `scene.generateVideos` (the node appears in
 * Preparing, nothing is generated); with one it sends nothing and focuses that node. `shotsNodeId` is read at press time, so a
 * press right after the first one already focuses. A press while the first is in flight sends nothing.
 */
export function generateVideosFlow(
  sceneId: string,
  send: (sceneId: string) => Promise<unknown>,
  shotsNodeId: () => string | null,
  focus: (nodeId: string) => void,
): () => Promise<void> {
  let pending = false;
  return async () => {
    const existing = shotsNodeId();
    if (existing !== null) return focus(existing);
    if (pending) return;
    pending = true;
    try {
      await send(sceneId);
    } finally {
      pending = false;
    }
  };
}

/** The text of a refused command (G9): the engine's message, else the error's text. */
export const refusalMessage = (e: unknown): string => (e instanceof Error && e.message !== '' ? e.message : String(e));

/** The scene's Shots node id from the store's scene row (`scene.upserted` patches set it). */
export const storedShotsNodeId = (sceneId: string): string | null =>
  (kineStore.getState().entities['scenes']?.[sceneId] as { shots_node_id?: string | null } | undefined)?.shots_node_id ?? null;

export function ScenePanelBody({ detail, projectId, onBibleChanged }: { detail: SceneDetailResult; projectId: string; onBibleChanged?: () => void }) {
  const [tab, setTab] = useState<ScenePanelTab>('Scene');
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const draft = useKine((s) => (s.ui.sceneEditDraft?.sceneId === detail.id ? s.ui.sceneEditDraft.text : ''));
  const [editsVersion, setEditsVersion] = useState(0);
  const edits = useSceneEdits(detail.id, editsVersion);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const edit = useMemo(
    () =>
      editFlow(
        detail.id,
        (type, payload) => getKine().command(type, payload as never, `project:${projectId}`),
        () => draftRef.current,
        () => setEditsVersion((v) => v + 1),
      ),
    [detail.id, projectId],
  );
  const confirming = useKine((s) => s.ui.approveSceneId === detail.id);
  const send = useRef((id: string): Promise<unknown> => Promise.resolve(id));
  send.current = (id) => getKine().command('scene.approve', { sceneId: id }, `project:${projectId}`);
  const flow = useMemo(() => approveFlow(detail.id, (id) => send.current(id)), [detail.id]);
  const generate = useMemo(
    () =>
      generateVideosFlow(
        detail.id,
        (id) => getKine().command('scene.generateVideos', { sceneId: id }, `project:${projectId}`),
        () => storedShotsNodeId(detail.id),
        focusNode,
      ),
    [detail.id, projectId],
  );
  const [reopening, setReopening] = useState(false);
  const [stagesVersion, setStagesVersion] = useState(0);
  const stages = useProjectStages(stagesVersion);
  const spend = useSceneSpend(detail.id);
  const reopen = useMemo(
    () =>
      reopenFlow(
        detail.id,
        (id) => getKine().command('scene.reopen', { sceneId: id }, `project:${projectId}`),
        () => setStagesVersion((v) => v + 1),
      ),
    [detail.id, projectId],
  );
  const next = useProjectNext((detail.approved ? 1 : 0) + (detail.plan ? 2 : 0) + (detail.planStage === 'confirmed' ? 4 : 0));
  const shotsNodeId = useKine((s) => (s.entities['scenes']?.[detail.id] as { shots_node_id?: string | null } | undefined)?.shots_node_id ?? null);
  const generateQuote = useShotsQuoteLabel(detail.approved ? shotsNodeId : null);
  const planReason = planBlockReason(next, detail.id);
  const heading = sceneHeading(detail);
  // A-18 extended to the scene panel: upper-case lines (slugline, cues) are bold runs, as the reference `k-doc` draws them.
  const sceneText = useMemo<SceneTextRun[]>(() => previewRuns(detail.text ?? '').map((r) => ({ text: r.text, ...(r.strong === true ? { bold: true } : {}) })), [detail.text]);
  return (
    <>
      <ScenePanel
        heading={heading}
        approved={detail.approved}
        slugline={detail.slugline ?? ''}
        facts={sceneFacts(detail)}
        summary={detail.summary ?? ''}
        sceneText={sceneText}
        characters={detail.characters.map((c) => asset(projectId, c, 'Looks the scene uses', 'user'))}
        locationAndProps={[
          ...(detail.location === null ? [] : [asset(projectId, detail.location, 'Location', 'mappin')]),
          ...detail.props.map((p) => asset(projectId, p, 'Prop', 'package')),
        ]}
        filmLook={filmLookText(detail.filmLook)}
        exchanges={toExchanges(edits)}
        draft={draft}
        onDraftChange={(text) => setSceneEditDraft({ sceneId: detail.id, text })}
        onSend={() => void edit.send()}
        onUndo={(editId) => void edit.undo(editId)}
        onApprove={flow.open}
        onReopen={() => setReopening(true)}
        stageStrip={
          <>
            <StageStrip stages={stages} />
            <SpendLine spend={spend} />
            <FixRoundSection sceneId={detail.id} />
            <PackSection sceneId={detail.id} />
          </>
        }
        generateBlockedReason={blockedReason(next, 'shots.generateDrafts', detail.id)}
        {...(planReason !== null ? { generateQuote: planReason } : generateQuote === null ? {} : { generateQuote })}
        onGenerateVideos={() => {
          setGenerateError(null);
          void generate().catch((e: unknown) => setGenerateError(refusalMessage(e)));
        }}
        {...(generateError === null ? {} : { generateError })}
        sceneEdit={{
          editing,
          onEdit: () => setEditing(true),
          form: (
            <SceneEditForm
              initial={{ slugline: detail.slugline ?? '', summary: detail.summary ?? '', duration: durationText(detail.estDurationSec) }}
              onSave={(changes) => getKine().command('scene.update', { id: detail.id, ...changes }, `project:${projectId}`)}
              onCancel={() => setEditing(false)}
            />
          ),
        }}
        onClose={() => select(null)}
        tabs={{
          active: tab,
          onChange: (t) => {
            setGenerateError(null);
            setTab(t);
          },
          body:
            tab === 'Bible' ? (
              <BibleTab sceneId={detail.id} projectId={projectId} bible={detail.bible ?? null} characters={detail.characters.map((c) => ({ subjectId: c.subjectId, name: c.name }))} onChanged={onBibleChanged ?? (() => undefined)} />
            ) : tab === 'Plan' ? (
              <PlanTab sceneId={detail.id} projectId={projectId} plan={detail.plan ?? null} planStage={detail.planStage ?? null} hasBible={(detail.bible ?? null) !== null} onChanged={onBibleChanged ?? (() => undefined)} />
            ) : tab === 'Sound' ? (
              <SoundTab sceneId={detail.id} projectId={projectId} soundPlan={detail.soundPlan ?? null} onChanged={onBibleChanged ?? (() => undefined)} />
            ) : (
              <></>
            ),
        }}
        shotsSkill={<SkillPicker label="Shots skill" scope={sceneSkillScope(projectId, detail.id, 'scene.splitShots')} />}
        editSkill={<SkillPicker label="Skills" scope={sceneSkillScope(projectId, detail.id, 'scene.edit')} />}
      />
      {reopening ? (
        <ReopenSceneDialog
          heading={heading}
          onCancel={() => setReopening(false)}
          onConfirm={() => {
            setReopening(false);
            void reopen();
          }}
        />
      ) : null}
      {confirming ? <ApproveSceneDialog heading={heading} onCancel={flow.cancel} onConfirm={() => void flow.confirm()} /> : null}
    </>
  );
}

/** The right slot's scene panel. The frame is there at once (M8); its content follows the query. */
export function ScenePanelLive() {
  const projectId = useKine((s) => s.ui.projectId);
  const sceneId = useKine((s) => (s.ui.selection?.kind === 'scene' ? s.ui.selection.id : null));
  const [version, setVersion] = useState(0);
  const detail = useSceneDetail(sceneId ?? '', version);
  if (projectId === null || sceneId === null || detail === null) return <aside className="k-detail" aria-label="Scene details" />;
  return <ScenePanelBody detail={detail} projectId={projectId} onBibleChanged={() => setVersion((v) => v + 1)} />;
}
