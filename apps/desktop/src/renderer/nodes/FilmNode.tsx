// Film node (W26, W27, canvas-nodes.md "Film"): one row per scene that has a Shots node, with a 52 × 30 thumbnail of each
// shot's selected take (`card.selected_take_id`) in scene, then shot order. There is no film table: the rows are derived from
// the store and are serialized to one string, so a node re-renders only when a selected take (or a shot's duration, a scene's
// name or order) changes. Export clips / Export timeline open the Export dialog (V16-T03).
// `data = { id }` only (13 §8). C7: below 40% zoom the node renders its header only.
import { memo, useEffect, useMemo, useState } from 'react';
import type { FilmBrief, QueryMap } from '@kine/schema';
import type { Node, NodeProps } from '@xyflow/react';
import { getKine } from '../kine';
import { GuideDialog } from './GuideDialog';
import { PreferencesDialog } from './PreferencesDialog';
import { StyleDialog, styleLabel } from './StyleDialog';
import { CreditsDialog } from './CreditsDialog';
import { DirectorReviewDialog, type OpenTarget } from './DirectorReviewDialog';
import { LessonsPanel } from '../lessons/LessonsPanel';
import type { LessonItem } from '../lessons/SuggestedLessons';
import { NewFilmDialog } from '../home/NewFilmDialog';
import { Dialog } from '../sheets/Dialog';
import { ExportDialog, type ExportMode } from '../export/ExportDialog';
import { useKine, select, kineStore, type KineState } from '../store';
import { useLowDetail } from '../canvas/live/lod';
import { mediaUrl } from '../cards/GenerationCard';
import type { BadgeSpec } from '../canvas/design/Badge';
import { FilmNodeView, type FilmRowSpec, type FilmThumb } from '../canvas/design/FilmNodeView';
import { formatDuration } from './ShotsNode';
import { sortedScenes } from './ScenesNode';

/** The Film badges: reference "In progress"; "Ready" once every shot of every listed scene has a selected take (A-42). */
const IN_PROGRESS: BadgeSpec = { tone: 'brand', icon: 'loader', label: 'In progress' };
const COMPLETE: BadgeSpec = { tone: 'success', icon: 'check', label: 'Ready' };

/** Thumbnails drawn before "+N" (canvas-full-pipeline.html draws five). */
const MAX_THUMBS = 5;

interface Clip {
  /** 1-based shot position in its scene. */
  n: number;
  asset: string | null;
  sec: number;
}
interface SceneRow {
  id: string;
  no: string;
  title: string;
  shots: number;
  clips: Clip[];
}
interface FilmData {
  rows: SceneRow[];
  /** Scenes without a Shots node yet. */
  rest: string[];
}

type Entity = Record<string, unknown>;

/** The Film data, as one JSON string (stable while no selected take changes). */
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

export function filmKey(s: Pick<KineState, 'entities'>): string {
  const scenes = sortedScenes(s.entities['scenes']);
  const shotsOf = new Map<string, { id: string; order: string; sec: number }[]>();
  for (const [id, h] of Object.entries(s.entities['shots'] ?? {}) as [string, Entity][]) {
    const scene = h['scene_id'];
    if (typeof scene !== 'string') continue;
    const list = shotsOf.get(scene) ?? [];
    list.push({ id, order: String(h['order_key'] ?? ''), sec: typeof h['duration_sec'] === 'number' ? h['duration_sec'] : 0 });
    shotsOf.set(scene, list);
  }
  const selectedOf = new Map<string, string>();
  for (const c of Object.values(s.entities['cards'] ?? {}) as Entity[]) {
    if (c['kind'] === 'shot_video' && typeof c['shot_id'] === 'string' && typeof c['selected_take_id'] === 'string') selectedOf.set(c['shot_id'], c['selected_take_id']);
  }
  const data: FilmData = { rows: [], rest: [] };
  scenes.forEach((scene, i) => {
    const no = `S${String(i + 1).padStart(2, '0')}`;
    if (scene.shots_node_id === null) {
      data.rest.push(no);
      return;
    }
    const shots = (shotsOf.get(scene.id) ?? []).sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : 1));
    const clips: Clip[] = [];
    shots.forEach((h, j) => {
      const take = selectedOf.get(h.id);
      if (take === undefined) return;
      const asset = (s.entities['takes']?.[take] as Entity | undefined)?.['output_asset_id'];
      clips.push({ n: j + 1, asset: typeof asset === 'string' ? asset : null, sec: h.sec });
    });
    const slug = scene.slugline;
    data.rows.push({ id: scene.id, no, title: slug === null || slug.trim() === '' ? 'Untitled scene' : slug, shots: shots.length, clips });
  });
  return JSON.stringify(data);
}

const total = (clips: readonly Clip[]): number => clips.reduce((n, c) => n + c.sec, 0);

/** The view props of the Film node from its data key. Pure. */
export function filmView(data: FilmData, projectId: string): { sub: string; badge: BadgeSpec; rows: FilmRowSpec[]; more?: string } {
  const shots = data.rows.reduce((n, r) => n + r.shots, 0);
  const clips = data.rows.flatMap((r) => r.clips);
  const rows: FilmRowSpec[] = data.rows.map((r) => {
    const thumbs: FilmThumb[] = r.clips.slice(0, MAX_THUMBS).map((c) => ({ type: 'clip', n: c.n, ...(c.asset === null ? {} : { src: mediaUrl(projectId, c.asset, 'poster') }) }));
    if (r.clips.length > MAX_THUMBS) thumbs.push({ type: 'more', label: `+${r.clips.length - MAX_THUMBS}` });
    if (r.clips.length === 0) thumbs.push({ type: 'gap' });
    const meta =
      r.clips.length === 0
        ? 'No clips yet'
        : r.clips.length === r.shots
          ? `${r.clips.length} ${r.clips.length === 1 ? 'clip' : 'clips'} · ${formatDuration(total(r.clips))}`
          : `${r.clips.length} of ${r.shots} ready · ${formatDuration(total(r.clips))}`;
    return { id: r.id, no: r.no, title: r.title, meta, thumbs };
  });
  const more = data.rest.length === 0 ? undefined : `${data.rest[0]} to ${data.rest.at(-1)} · ${data.rest.length} ${data.rest.length === 1 ? 'scene' : 'scenes'}`;
  return {
    sub: `${clips.length} of ${shots} clips · ${formatDuration(total(clips))}`,
    badge: shots > 0 && clips.length === shots ? COMPLETE : IN_PROGRESS,
    rows,
    ...(more === undefined ? {} : { more }),
  };
}

type FilmFlowNode = Node<{ id: string }>;

export default memo(function FilmNode({ data, selected }: NodeProps<FilmFlowNode>) {
  const key = useKine((s) => filmKey(s));
  const projectId = useKine((s) => s.ui.projectId);
  const lod = useLowDetail();
  const view = useMemo(() => filmView(JSON.parse(key) as FilmData, projectId ?? ''), [key, projectId]);
  const brief = useKine((s) => {
    const p = Object.values(s.entities['project'] ?? {})[0] as { brief?: FilmBrief | null } | undefined;
    return p?.brief ?? null;
  });
  const [editing, setEditing] = useState(false);
  // Export dialog (V16-T03): the footer buttons only open it; nothing runs until Export is pressed.
  const [exportMode, setExportMode] = useState<ExportMode | null>(null);
  const lastExportDir = useKine((s) => s.app.settings?.lastExportDir ?? null);
  const selectedCardId = useKine((s) => (s.ui.selection?.kind === 'card' ? s.ui.selection.id : null));
  const exportScenes = useMemo(() => (JSON.parse(key) as FilmData).rows.map((r) => ({ id: r.id, no: r.no, title: r.title })), [key]);
  // The style lock version (V3-T12): refetched on mount and after the Style dialog changes it.
  const [styleOpen, setStyleOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [directorOpen, setDirectorOpen] = useState(false);
  // A shot opens through its shot_video card's inspector (the card the Shots node draws); a scene opens its panel.
  const openTarget = (t: OpenTarget): void => {
    if (t.kind === 'scene') return select({ kind: 'scene', id: t.id });
    const card = Object.entries(kineStore.getState().entities['cards'] ?? {}).find(([, c]) => (c as Entity)['kind'] === 'shot_video' && (c as Entity)['shot_id'] === t.id);
    if (card !== undefined) select({ kind: 'card', id: card[0] });
  };
  const [lock, setLock] = useState<QueryMap['project.preferences']['result']['styleLock']>(null);
  const refetchLock = (): void => {
    getKine()
      .query('project.preferences', {}, `project:${projectId ?? ''}`)
      .then((p) => setLock(p.styleLock), () => undefined);
  };
  useEffect(refetchLock, [projectId]);
  // The guide (S18-T06, A-102): refetched on mount, when film.updateGuide resolves and when a film.writeGuide run changes.
  const [guide, setGuide] = useState<QueryMap['film.guide']['result'] | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const writeRuns = useKine((s) =>
    Object.values(s.entities['llmRuns'] ?? {})
      .filter((r) => (r as Entity)['step'] === 'film.writeGuide')
      .map((r) => `${String((r as Entity)['status'])}:${String((r as Entity)['finished_at'])}`)
      .join(','),
  );
  const refetchGuide = (): Promise<void> =>
    getKine()
      .query('film.guide', {}, `project:${projectId ?? ''}`)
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
  // Lessons (DL-100, V13-T04): read from the project stream (snapshot `lessons` + `lesson.upserted`), so the count follows every lesson write.
  const lessonsKey = useKine((st) => lessonsKeyOf(st));
  const lessons = useMemo(() => lessonItems(lessonsKey), [lessonsKey]);
  const [lessonsOpen, setLessonsOpen] = useState(false);
  const refetchLessons = (): void => undefined;
  const proposedCount = lessons.filter((l) => l.status === 'proposed').length;
  const [pending, setPending] = useState<FilmBrief | null>(null);
  const send = (next: FilmBrief, applyStyle: boolean): void => {
    setPending(null);
    void getKine().command('film.updateBrief', { brief: next, applyStyle });
  };
  const save = (next: FilmBrief): void => {
    setEditing(false);
    // The confirm shows only when the style changed (DL-97 (3)); a film with no brief has no style to compare.
    if (brief !== null && (next.style !== brief.style || (next.styleCustom ?? '') !== (brief.styleCustom ?? ''))) setPending(next);
    else send(next, false);
  };
  return (
    <div data-testid="film-node" data-node-id={data.id}>
      <FilmNodeView {...view} onExportClips={() => setExportMode('clips')} onExportTimeline={() => setExportMode('timeline')} selected={selected === true} lod={lod} onEditBrief={() => setEditing(true)} onPreferences={() => setPrefsOpen(true)} style={{ label: styleLabel(lock), onOpen: () => setStyleOpen(true) }} onCredits={() => setCreditsOpen(true)} onDirectorReview={() => setDirectorOpen(true)} guide={{ label: guideLabel, writing, onOpen: () => setGuideOpen(true) }} lessons={{ proposed: proposedCount, onOpen: () => setLessonsOpen(true) }} />
      {lessonsOpen ? <LessonsPanel lessons={lessons} stream={`project:${projectId ?? ''}`} onChanged={refetchLessons} onClose={() => setLessonsOpen(false)} /> : null}
      {guideOpen ? <GuideDialog markdown={guide?.markdown ?? ''} writing={writing} onSave={saveGuide} onClose={() => setGuideOpen(false)} /> : null}
      {styleOpen ? <StyleDialog onChanged={refetchLock} onClose={() => { setStyleOpen(false); refetchLock(); }} /> : null}
      {creditsOpen ? <CreditsDialog onClose={() => setCreditsOpen(false)} /> : null}
      {directorOpen ? <DirectorReviewDialog onClose={() => setDirectorOpen(false)} onOpen={openTarget} /> : null}
      {prefsOpen ? <PreferencesDialog onClose={() => setPrefsOpen(false)} /> : null}
      {editing ? <NewFilmDialog videoModels={[]} edit={{ brief }} onSave={save} onClose={() => setEditing(false)} /> : null}
      {exportMode !== null && projectId !== null ? <ExportDialog mode={exportMode} projectId={projectId} scenes={exportScenes} selectedCardId={selectedCardId} destination={lastExportDir} onClose={() => setExportMode(null)} /> : null}
      {pending !== null ? (
        <Dialog title="Apply the new style to the film's look?" onClose={() => setPending(null)} width={460}>
          <p className="k-dialog__text">The style changed. Apply it to the film's look, or keep the look you have.</p>
          <div className="k-dialog__actions">
            <button type="button" className="k-btn k-btn--ghost" onClick={() => send(pending, false)}>
              Keep look
            </button>
            <button type="button" className="k-btn k-btn--primary" onClick={() => send(pending, true)}>
              Apply
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
});
