// Scenes node (13 §4, 04 §7): the virtualized scene list with edit, add, delete, reorder and Approve list. Order is a
// fractional key the engine computes (02 §1); this view only names the neighbour a scene goes behind.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { Node, NodeProps } from '@xyflow/react';
import { ArrowDown, ArrowUp, Palette, Pencil, Plus, Trash2 } from 'lucide-react';
import { getKine } from '../kine';
import { openScene, useEntity, useKine } from '../store';
import { Badge, Button, ICON, IconButton, Input, Panel, TextArea } from '../ui';
import { toneForState } from '../canvas/nodeTypes';
import { CHARACTERS_FLAG, useDevFlag } from '../store/dev-flags';
import { isStyleEmpty, StyleFields, toStyleDraft, type StyleDraft } from './StyleNode';
import styles from './ScenesNode.module.css';

export interface SceneRow {
  id: string;
  order_key: string;
  slugline: string | null;
  summary: string | null;
  est_duration_sec: number | null;
  shots_node_id: string | null;
}

export interface SceneDraft {
  id: string;
  slugline: string;
  summary: string;
  est: string;
}

export type SceneField = 'slugline' | 'summary' | 'duration';

const blank = (s: string | null | undefined): boolean => s === null || s === undefined || s.trim() === '';

/** The fields a scene still lacks (02: null = missing), in column order. */
export function missingFields(s: SceneRow): SceneField[] {
  const out: SceneField[] = [];
  if (blank(s.slugline)) out.push('slugline');
  if (blank(s.summary)) out.push('summary');
  if (s.est_duration_sec === null || s.est_duration_sec === undefined) out.push('duration');
  return out;
}

/**
 * The scenes of the store map in `order_key` order (bytewise, like the engine's TEXT sort). A scene built from
 * `scene.upserted` patches lacks the fields no patch has set yet: those read as NULL (02: null = missing).
 */
export function sortedScenes(entities: Record<string, unknown> | undefined): SceneRow[] {
  return (Object.entries(entities ?? {}) as [string, Partial<SceneRow>][])
    .filter(([, s]) => typeof s.order_key === 'string')
    .map(([id, s]) => ({
      id,
      order_key: s.order_key!,
      slugline: s.slugline ?? null,
      summary: s.summary ?? null,
      est_duration_sec: s.est_duration_sec ?? null,
      shots_node_id: s.shots_node_id ?? null,
    }))
    .sort((a, b) => (a.order_key < b.order_key ? -1 : a.order_key > b.order_key ? 1 : a.id < b.id ? -1 : 1));
}

/** The neighbour a scene at `index` goes behind to move by `delta` (`null` = the front); undefined = cannot move. */
export function moveTarget(scenes: readonly SceneRow[], index: number, delta: -1 | 1): { after: string | null } | undefined {
  const to = index + delta;
  if (to < 0 || to >= scenes.length) return undefined;
  return { after: delta === -1 ? (scenes[index - 2]?.id ?? null) : scenes[index + 1]!.id };
}

/** `""` = missing; anything else must be a whole number of seconds. */
export function parseDuration(text: string): number | null | 'invalid' {
  const t = text.trim();
  if (t === '') return null;
  return /^\d+$/.test(t) ? Number(t) : 'invalid';
}

/** 13 §8 estimate; rows are measured after render. */
const ROW_ESTIMATE = 112;
const LIST_HEIGHT = 340;

export interface ScenesNodeViewProps {
  state: string | undefined;
  stateReason: string | null | undefined;
  approval: string | undefined;
  scenes: readonly SceneRow[];
  draft: SceneDraft | null;
  busy: boolean;
  error: string | null;
  /** Creates the scene's shots node and opens its canvas; the button stays disabled while no handler is passed. */
  onCreateVideos?: (id: string) => void;
  /** Slot under a scene row's summary for the per-scene style override (2.04); each slot reads its own scene. */
  renderStyleOverride?: (sceneId: string) => ReactNode;
  onAdd(after: string | null | undefined): void;
  onEdit(id: string): void;
  onDraft(draft: SceneDraft): void;
  onSave(): void;
  onCancel(): void;
  onDelete(id: string): void;
  onMove(id: string, after: string | null): void;
  onApprove(): void;
  onRetry(): void;
}

function Missing({ children }: { children: string }) {
  return <span className={styles['missing']}>{children}</span>;
}

interface RowProps {
  p: ScenesNodeViewProps;
  scene: SceneRow;
  index: number;
}

function SceneRowView({ p, scene, index }: RowProps) {
  const missing = missingFields(scene);
  const hasShots = scene.shots_node_id !== null;
  const editing = p.draft?.id === scene.id ? p.draft : null;
  const up = moveTarget(p.scenes, index, -1);
  const down = moveTarget(p.scenes, index, 1);
  return (
    <>
      <div className={styles['number']}>{index + 1}</div>
      <div className={styles['body']}>
        {editing !== null ? (
          <div className={`${styles['form']} nodrag nowheel`}>
            <label className={styles['field']}>
              Slugline
              <Input value={editing.slugline} onChange={(e) => p.onDraft({ ...editing, slugline: e.target.value })} />
            </label>
            <label className={styles['field']}>
              Summary
              <TextArea value={editing.summary} onChange={(e) => p.onDraft({ ...editing, summary: e.target.value })} />
            </label>
            <label className={styles['field']}>
              Estimated duration (seconds)
              <Input inputMode="numeric" disabled={hasShots} value={editing.est} onChange={(e) => p.onDraft({ ...editing, est: e.target.value })} />
            </label>
            <div className={styles['actions']}>
              <Button variant="primary" disabled={p.busy} onClick={p.onSave}>
                Save scene
              </Button>
              <Button variant="ghost" disabled={p.busy} onClick={p.onCancel}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className={styles['slugline']}>{blank(scene.slugline) ? <Missing>Missing slugline</Missing> : scene.slugline}</div>
            <div className={styles['summary']}>{blank(scene.summary) ? <Missing>Missing summary</Missing> : scene.summary}</div>
            <div className={styles['meta']}>
              {scene.est_duration_sec === null ? <Missing>Missing duration</Missing> : <span>{`${scene.est_duration_sec} s`}</span>}
              <Badge tone={hasShots ? 'accent' : 'neutral'}>{hasShots ? 'Has shots' : 'No shots'}</Badge>
              {missing.length > 0 ? <Badge tone="warning">{`${missing.length} missing`}</Badge> : null}
              <Button variant="ghost" disabled={p.onCreateVideos === undefined || p.busy} onClick={() => p.onCreateVideos?.(scene.id)}>
                Create videos
              </Button>
            </div>
            {p.renderStyleOverride?.(scene.id)}
          </>
        )}
      </div>
      <div className={styles['rowTools']}>
        <div className={styles['toolRow']}>
          <IconButton label="Move up" icon={<ArrowUp {...ICON} />} disabled={p.busy || up === undefined} onClick={() => up && p.onMove(scene.id, up.after)} />
          <IconButton label="Move down" icon={<ArrowDown {...ICON} />} disabled={p.busy || down === undefined} onClick={() => down && p.onMove(scene.id, down.after)} />
        </div>
        <div className={styles['toolRow']}>
          <IconButton label="Edit scene" icon={<Pencil {...ICON} />} disabled={p.busy || editing !== null} onClick={() => p.onEdit(scene.id)} />
          <IconButton label="Add scene below" icon={<Plus {...ICON} />} disabled={p.busy} onClick={() => p.onAdd(scene.id)} />
          <IconButton label="Delete scene" icon={<Trash2 {...ICON} />} disabled={p.busy || hasShots} onClick={() => p.onDelete(scene.id)} />
        </div>
      </div>
    </>
  );
}

/** Presentation only; the container below owns the commands and the store. */
export function ScenesNodeView(p: ScenesNodeViewProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: p.scenes.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_ESTIMATE,
    overscan: 4,
    initialRect: { width: 0, height: LIST_HEIGHT },
    getItemKey: (i) => p.scenes[i]?.id ?? i,
  });
  // A scene just added (or opened for editing) may be outside the window: bring it in.
  const draftId = p.draft?.id;
  const scrollToIndex = virtual.scrollToIndex;
  const draftIndex = draftId === undefined ? -1 : p.scenes.findIndex((s) => s.id === draftId);
  useEffect(() => {
    if (draftIndex >= 0) scrollToIndex(draftIndex);
  }, [draftIndex, draftId, scrollToIndex]);
  const working = p.state === 'preparing' || p.state === 'working';
  const failed = p.state === 'failed' || p.state === 'interrupted';
  const approved = p.approval === 'approved' || p.approval === 'locked';
  const canEdit = p.state === 'ready';

  return (
    <Panel className={styles['node']} data-testid="scenes-node">
      <div className={styles['head']}>
        <div className={styles['title']}>Scenes</div>
        <div className={styles['badges']}>
          <Badge>{`${p.scenes.length} scenes`}</Badge>
          {approved ? <Badge tone="success">Approved</Badge> : <Badge tone={toneForState(p.state)}>{p.state ?? ''}</Badge>}
        </div>
      </div>

      {working ? <div className={styles['hint']}>Extracting scenes from the script…</div> : null}
      {failed ? (
        <div role="alert" className={styles['actions']}>
          <Badge tone={toneForState(p.state)}>{p.state === 'interrupted' ? `Interrupted: ${p.stateReason ?? 'work stopped'}` : (p.stateReason ?? 'Failed')}</Badge>
          <Button variant="primary" disabled={p.busy} onClick={p.onRetry}>
            Retry
          </Button>
        </div>
      ) : null}
      {p.error !== null ? (
        <div role="alert">
          <Badge tone="danger">{p.error}</Badge>
        </div>
      ) : null}

      {canEdit ? (
        <>
          {p.scenes.length === 0 ? <div className={styles['hint']}>No scenes yet. Add the first one.</div> : null}
          <div ref={scroller} className={`${styles['list']} nodrag nowheel`} data-testid="scenes-list" hidden={p.scenes.length === 0}>
            <div className={styles['spacer']} style={{ height: virtual.getTotalSize() }}>
              {virtual.getVirtualItems().map((item) => {
                const scene = p.scenes[item.index]!;
                return (
                  <div
                    key={item.key}
                    ref={virtual.measureElement}
                    data-index={item.index}
                    data-testid="scene-row"
                    className={styles['row']}
                    style={{ transform: `translateY(${item.start}px)` }}
                  >
                    <SceneRowView p={p} scene={scene} index={item.index} />
                  </div>
                );
              })}
            </div>
          </div>
          <div className={styles['actions']}>
            <Button disabled={p.busy} onClick={() => p.onAdd(undefined)}>
              Add scene
            </Button>
            {!approved ? (
              <Button variant="primary" disabled={p.busy || p.scenes.length === 0} onClick={p.onApprove}>
                Approve list
              </Button>
            ) : (
              <span className={styles['hint']}>List approved. Scenes stay editable until their shots exist.</span>
            )}
          </div>
        </>
      ) : null}
    </Panel>
  );
}

/**
 * The per-scene "Style override" entry (DL-15, Q-2-2): behind the unfinished-UI flag; reads only its own scene's
 * `style_override`, so one `scene.upserted` re-renders one row (Q-1-106).
 */
export function SceneStyleOverride({ sceneId }: { sceneId: string }) {
  const on = useDevFlag(CHARACTERS_FLAG);
  const projectId = useKine((s) => s.ui.projectId);
  const override = useEntity<{ style_override?: unknown }, unknown>('scenes', sceneId, (s) => s?.style_override);
  const [draft, setDraft] = useState<StyleDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!on) return null;
  const active = override !== null && override !== undefined && !isStyleEmpty(override);
  const send = async (style: StyleDraft | null): Promise<void> => {
    if (projectId === null) return;
    setBusy(true);
    setError(null);
    try {
      await getKine().command('scene.styleOverride', { sceneId, style }, `project:${projectId}`);
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  if (draft === null) {
    return (
      <div className={styles['meta']} data-testid="style-override">
        <Button variant="ghost" onClick={() => setDraft(toStyleDraft(override))}>
          <Palette {...ICON} />
          Style override
        </Button>
        {active ? <Badge tone="accent">Overrides project style</Badge> : null}
      </div>
    );
  }
  return (
    <div className={styles['form']} data-testid="style-override">
      <div className={styles['hint']}>Replaces the project style for this scene.</div>
      {error !== null ? (
        <div role="alert">
          <Badge tone="danger">{error}</Badge>
        </div>
      ) : null}
      <StyleFields draft={draft} disabled={busy} onChange={setDraft} />
      <div className={styles['actions']}>
        <Button variant="primary" disabled={busy} onClick={() => void send(draft)}>
          Save override
        </Button>
        <Button variant="ghost" disabled={busy || !active} onClick={() => void send(null)}>
          Clear override
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => setDraft(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

type ScenesFlowNode = Node<{ id: string }>;

const toDraft = (s: SceneRow): SceneDraft => ({ id: s.id, slugline: s.slugline ?? '', summary: s.summary ?? '', est: s.est_duration_sec === null ? '' : String(s.est_duration_sec) });

export default function ScenesNode({ data }: NodeProps<ScenesFlowNode>) {
  const id = data.id;
  const projectId = useKine((s) => s.ui.projectId);
  const state = useEntity<{ state?: string }, string | undefined>('nodes', id, (n) => n?.state);
  const stateReason = useEntity<{ state_reason?: string | null }, string | null | undefined>('nodes', id, (n) => n?.state_reason);
  const approval = useEntity<{ approval?: string }, string | undefined>('nodes', id, (n) => n?.approval);
  const entities = useKine((s) => s.entities['scenes']);
  const scenes = useMemo(() => sortedScenes(entities), [entities]);
  const [draft, setDraft] = useState<SceneDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => () => void (live.current = false), []);

  const stream = `project:${projectId ?? ''}` as const;
  const run = async (work: () => Promise<void>): Promise<void> => {
    if (projectId === null) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      if (live.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const command = getKine().command.bind(getKine());

  return (
    <ScenesNodeView
      state={state}
      stateReason={stateReason}
      approval={approval}
      scenes={scenes}
      draft={draft}
      busy={busy}
      error={error}
      renderStyleOverride={(sceneId) => <SceneStyleOverride sceneId={sceneId} />}
      onAdd={(after) =>
        void run(async () => {
          const out = await command('scene.create', after === undefined ? {} : { after }, stream);
          setDraft({ id: out.id, slugline: '', summary: '', est: '' });
        })
      }
      onEdit={(sceneId) => {
        const s = scenes.find((x) => x.id === sceneId);
        if (s !== undefined) setDraft(toDraft(s));
      }}
      onDraft={setDraft}
      onCancel={() => setDraft(null)}
      onSave={() =>
        void run(async () => {
          if (draft === null) return;
          const est = parseDuration(draft.est);
          if (est === 'invalid') throw new Error('Duration must be a whole number of seconds');
          const current = scenes.find((x) => x.id === draft.id);
          // A scene with a shots node only takes slugline and summary (04 §7).
          const patch = current?.shots_node_id != null ? {} : { estDurationSec: est };
          await command('scene.update', { id: draft.id, slugline: draft.slugline, summary: draft.summary, ...patch }, stream);
          setDraft(null);
        })
      }
      onDelete={(sceneId) =>
        void run(async () => {
          await command('scene.delete', { id: sceneId }, stream);
          if (draft?.id === sceneId) setDraft(null);
        })
      }
      onCreateVideos={(sceneId) =>
        void run(async () => {
          await command('scene.createVideos', { sceneId }, stream);
          openScene(sceneId);
        })
      }
      onMove={(sceneId, after) => void run(async () => void (await command('scene.reorder', { id: sceneId, after }, stream)))}
      onApprove={() => void run(async () => void (await command('scenes.approve', { id }, stream)))}
      onRetry={() => void run(async () => void (await command('node.retry', { id }, stream)))}
    />
  );
}
