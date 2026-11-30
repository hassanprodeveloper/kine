// The live scene panel (W17, R1): `R/scenes/design/ScenePanel.tsx` fed by `scene.detail` for the selected scene, read-only.
// Approve opens the confirmation (R3, `ui.approveSceneId`) and Confirm sends `scene.approve` (W19); Generate videos stays a
// no-op until S2-T14; Edit with Claude is left out until S4-T06; the panel closes with `select(null)`.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SceneDetailResult, SceneSubjectUse } from '@kine/schema';
import { imageUrl } from '../cards/GenerationCard';
import { getKine } from '../kine';
import { select, setApproveScene, useKine } from '../store';
import { previewRuns } from '../nodes/script/preview';
import { ApproveSceneDialog } from './design/ApproveSceneDialog';
import { ScenePanel, type SceneAsset, type SceneTextRun } from './design/ScenePanel';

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
export function useSceneDetail(sceneId: string): SceneDetailResult | null {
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
  }, [projectId, sceneId, key]);
  return detail?.sceneId === sceneId ? detail.value : null;
}

function asset(projectId: string, subject: SceneSubjectUse, sub: string): SceneAsset {
  const look = subject.lookUsed;
  const locked = look?.lockedAssetId ?? null;
  return {
    id: subject.subjectId,
    name: subject.name,
    sub,
    look: look?.name ?? '',
    locked: locked !== null,
    // `app-media://` serves only ready assets; a look with no locked sheet draws the bare thumbnail frame (nothing sized, U-list).
    image:
      locked === null ? null : (
        <img src={imageUrl(projectId, locked)} alt="" width={150} style={{ display: 'block', width: 150, height: 'auto' }} />
      ),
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

/** The film look line: a scene override lists its fields, else the project default (reference text). */
export function filmLookText(look: SceneDetailResult['filmLook']): string {
  if (!look.overridden) return 'Project default';
  const parts = [look.filmLook, look.lens, look.lighting, look.palette, look.freeText].filter((p): p is string => p !== null && p.trim() !== '');
  return parts.length === 0 ? 'Project default' : parts.join(' · ');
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

export function ScenePanelBody({ detail, projectId }: { detail: SceneDetailResult; projectId: string }) {
  const [draft, setDraft] = useState('');
  const confirming = useKine((s) => s.ui.approveSceneId === detail.id);
  const send = useRef((id: string): Promise<unknown> => Promise.resolve(id));
  send.current = (id) => getKine().command('scene.approve', { sceneId: id }, `project:${projectId}`);
  const flow = useMemo(() => approveFlow(detail.id, (id) => send.current(id)), [detail.id]);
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
        characters={detail.characters.map((c) => asset(projectId, c, 'Looks the scene uses'))}
        locationAndProps={[
          ...(detail.location === null ? [] : [asset(projectId, detail.location, 'Location')]),
          ...detail.props.map((p) => asset(projectId, p, 'Prop')),
        ]}
        filmLook={filmLookText(detail.filmLook)}
        exchanges={[]}
        withEdit={false}
        draft={draft}
        onDraftChange={setDraft}
        onSend={() => undefined}
        onUndo={() => undefined}
        onApprove={flow.open}
        // Generate videos on an approved scene is S2-T14.
        onGenerateVideos={() => undefined}
        onClose={() => select(null)}
      />
      {confirming ? <ApproveSceneDialog heading={heading} onCancel={flow.cancel} onConfirm={() => void flow.confirm()} /> : null}
    </>
  );
}

/** The right slot's scene panel. The frame is there at once (M8); its content follows the query. */
export function ScenePanelLive() {
  const projectId = useKine((s) => s.ui.projectId);
  const sceneId = useKine((s) => (s.ui.selection?.kind === 'scene' ? s.ui.selection.id : null));
  const detail = useSceneDetail(sceneId ?? '');
  if (projectId === null || sceneId === null || detail === null) return <aside className="k-detail" aria-label="Scene details" />;
  return <ScenePanelBody detail={detail} projectId={projectId} />;
}
