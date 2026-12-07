// Script node (13 §4, 04 §7): the compact canvas face (DL-133). It draws the design ScriptNodeView in every state: header and
// status, the mono preview, counts, the read-only note when approved, and a footer with Open (and Duplicate as new version
// once approved). Review, skill picker, Approve, Edit, Paste and Treatment live in the Script panel (R/nodes/script/ScriptPanel.tsx).
// "Duplicate as new version" (W6, DL-69) copies the approved text into a new editable version. Header only below 40% zoom (C7).
import { useEffect, useMemo, useState } from 'react';
import { type Node, type NodeProps } from '@xyflow/react';
import { useLowDetail } from '../canvas/live/lod';
import type { ScriptVersionEntry } from '@kine/schema';
import type { KineClient } from '@kine/schema/client';
import { getKine } from '../kine';
import { kineStore, openScriptPanel, useEntity, useKine, type KineState } from '../store';
import type { StoreApi } from 'zustand/vanilla';
import { Button } from '../ui/kit';
import { compactLabel, selectedNames, useSkillSelection, type SkillScope } from '../skills/useSkillSelection';
import { NodeFrame } from '../canvas/design/NodeFrame';
import { ScriptNodeView as ScriptNodeDesign } from '../canvas/design/ScriptNodeView';
import { previewRuns, scriptCounts } from './script/preview';
import { APPROVED_BADGE, stateBadge, stateFrame } from './script/stateBadge';
import styles from './ScriptNode.module.css';

export type ScriptMode = 'view' | 'paste' | 'edit';

/** `idea.skip` (W5) asks the Script node to open in paste mode; `detail` is the Script node id. */
export const SCRIPT_PASTE_EVENT = 'kine:script-paste';

export interface ScriptNodeViewProps {
  state: string | undefined;
  approval: string | undefined;
  versions: readonly ScriptVersionEntry[];
  selectedId: string | null;
  /** A load or action error: one alert line on the node; the badge detail lives in the panel. */
  error: string | null;
  /** Approved node: "N scenes", "N characters", "N locations" from the project snapshot. */
  counts?: readonly string[];
  /** Approved node: how many skills were selected; shown as "N skills" when above 0, never names (11 §5). */
  skillCount?: number;
  /** React Flow selection: `k-node--selected`. */
  selected?: boolean;
  /** Below 40% zoom: the header only (C7). */
  lod?: boolean;
  /** Approved: `script.duplicate` (W6). */
  onDuplicate?(): void;
  /** failed / interrupted: Retry in the footer (`node.retry`); the versions stay. */
  onRetry?(): void;
  /** The node id: `data-node-id` on the root, so closing the Script panel can focus its Open button. */
  nodeId?: string;
  /** Open: shows the Script panel (DL-133). */
  onOpen?(): void;
}

/** The version shown: the newest once it is approved (it is the current one, DL-69), else the picked one, else the newest. */
export function shownVersion(versions: readonly ScriptVersionEntry[], selectedId: string | null): ScriptVersionEntry | undefined {
  const latest = versions[versions.length - 1];
  if (latest !== undefined && latest.approvedAt !== null) return latest;
  return versions.find((v) => v.id === selectedId) ?? latest;
}

/** Where the Scenes skill selection lives: the script node, step `script.extract` (11 §5). */
export const scriptSkillScope = (projectId: string, nodeId: string): SkillScope => ({ projectId, targetId: nodeId, stepId: 'script.extract' });

export function isScriptLocked(approval: string | undefined, versions: readonly ScriptVersionEntry[]): boolean {
  // The current (newest) version decides: after a duplicate the older approved versions no longer lock the node (DL-69).
  const latest = versions[versions.length - 1];
  return latest === undefined ? approval === 'locked' : latest.approvedAt !== null;
}

/** Presentation only; the container below owns the commands and the query. */
/** DL-133 (3): `script.duplicate`, then the Script panel opens on the new draft in edit mode; a failure throws and opens nothing. */
export async function duplicateAndOpen(send: (payload: { versionId: string }) => Promise<{ versionId: string }>, nodeId: string, versionId: string, store: StoreApi<KineState> = kineStore): Promise<void> {
  const out = await send({ versionId });
  openScriptPanel(nodeId, { versionId: out.versionId, mode: 'edit' }, store);
}

export function ScriptNodeView(p: ScriptNodeViewProps) {
  const locked = isScriptLocked(p.approval, p.versions);
  const shown = shownVersion(p.versions, p.selectedId);
  const frame = stateFrame(p.state);
  const nodeAttr = p.nodeId !== undefined ? { 'data-node-id': p.nodeId } : {};
  const openButton = <Button size="sm" onPress={p.onOpen}>Open</Button>;
  const errorLine = p.error !== null ? <div className="k-node__line" role="alert">{p.error}</div> : null;
  if (shown === undefined) {
    // A-U13-5: no version yet; Paste lives in the panel.
    return (
      <div data-testid="script-node" {...nodeAttr}>
        <NodeFrame kind="script" ports={{ in: true, out: true }} icon="script" title="Script" badge={stateBadge(p.state)} {...(frame !== undefined ? { frame } : {})} selected={p.selected ?? false} lod={p.lod ?? false}>
          <div className="k-node__body">
            <div className="k-node__line">No script yet</div>
            {errorLine}
          </div>
          <div className="k-node__foot" data-part="foot">
            <span className="k-spacer" />
            {p.onRetry !== undefined && frame !== undefined ? <Button variant="primary" size="sm" onPress={p.onRetry}>Retry</Button> : null}
            {openButton}
          </div>
        </NodeFrame>
      </div>
    );
  }
  const retry = frame !== undefined && p.onRetry !== undefined;
  const duplicate = locked && p.onDuplicate !== undefined;
  // The default footer fits the plain case; Retry or an error line needs its own.
  const foot =
    retry || errorLine !== null ? (
      <>
        {errorLine}
        <div className="k-node__foot" data-part="foot">
          <span className="k-spacer" />
          {retry ? <Button variant="primary" size="sm" onPress={p.onRetry}>Retry</Button> : null}
          {duplicate ? <Button size="sm" onPress={p.onDuplicate}>Duplicate as new version</Button> : null}
          {openButton}
        </div>
      </>
    ) : undefined;
  return (
    <div data-testid="script-node" {...nodeAttr}>
      <ScriptNodeDesign
        badge={locked ? APPROVED_BADGE : stateBadge(p.state)}
        {...(frame !== undefined ? { frame } : {})}
        sub={`v${shown.version}`}
        preview={shown.text === undefined ? [] : previewRuns(shown.text)}
        counts={[...(p.counts ?? []), ...(p.skillCount !== undefined && p.skillCount > 0 ? [compactLabel(p.skillCount)] : [])]}
        locked={locked}
        {...(duplicate ? { onDuplicate: p.onDuplicate } : { duplicate: false })}
        {...(p.onOpen !== undefined ? { onOpen: p.onOpen } : {})}
        {...(foot !== undefined ? { foot } : {})}
        previewClass={`${styles['preview']} nodrag nowheel`}
        selected={p.selected ?? false}
        lod={p.lod ?? false}
      />
    </div>
  );
}

export interface ScriptSession {
  reload(): Promise<void>;
  /** Fetches one older version's text (Q-1-102); a version's text never changes, so it is fetched once. */
  loadText(versionId: string): Promise<void>;
  dispose(): void;
}

type ScriptQueryClient = Pick<KineClient, 'query' | 'subscribe'>;

/**
 * Keeps `script.versions` current for one project: loads it, reloads on every `script.*` event on the project
 * stream (Q-1-99) and fetches the text of a version the picker selects (Q-1-102).
 */
export function createScriptSession(
  client: ScriptQueryClient,
  projectId: string,
  fromSeq: number | null,
  onChange: (versions: ScriptVersionEntry[], error: string | null) => void,
): ScriptSession {
  const stream = `project:${projectId}` as const;
  const texts = new Map<string, string>();
  let list: ScriptVersionEntry[] = [];
  let live = true;
  let token = 0;
  const publish = (error: string | null): void => {
    if (live) onChange(list.map((v) => (v.text === undefined && texts.has(v.id) ? { ...v, text: texts.get(v.id)! } : v)), error);
  };
  const fetchList = async (versionId?: string): Promise<void> => {
    const mine = ++token;
    try {
      const out = await client.query('script.versions', versionId === undefined ? {} : { versionId }, stream);
      if (mine !== token) return;
      for (const v of out) if (v.text !== undefined) texts.set(v.id, v.text);
      list = out;
      publish(null);
    } catch (err) {
      if (mine === token) publish(err instanceof Error ? err.message : String(err));
    }
  };
  const off = client.subscribe(stream, fromSeq, (f) => {
    if (f.events.some((e) => e.type.startsWith('script.'))) void fetchList();
  });
  return {
    reload: () => fetchList(),
    loadText: (id) => (texts.has(id) ? Promise.resolve() : fetchList(id)),
    dispose() {
      live = false;
      off();
    },
  };
}

type ScriptFlowNode = Node<{ id: string }>;

export default function ScriptNode({ data, selected }: NodeProps<ScriptFlowNode>) {
  const id = data.id;
  // C7: below 40% zoom the node is its header only.
  const lod = useLowDetail();
  const projectId = useKine((s) => s.ui.projectId);
  const state = useEntity<{ state?: string }, string | undefined>('nodes', id, (n) => n?.state);
  const approval = useEntity<{ approval?: string }, string | undefined>('nodes', id, (n) => n?.approval);
  const [versions, setVersions] = useState<ScriptVersionEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Counts from the project snapshot (scene and subject rows); no new query.
  const sceneCount = useKine((s) => Object.keys(s.entities['scenes'] ?? {}).length);
  const subjects = useKine((s) => s.entities['subjects']);
  const counts = useMemo(() => scriptCounts(sceneCount, Object.values(subjects ?? {}) as { kind?: string }[]), [sceneCount, subjects]);

  const skills = useSkillSelection(scriptSkillScope(projectId ?? '', id));
  const skillCount = selectedNames(skills.rows, skills.names).length;

  const session = useMemo(
    () =>
      projectId === null
        ? null
        : createScriptSession(getKine(), projectId, kineStore.getState().streams[`project:${projectId}`] ?? null, (v, e) => {
            setVersions(v);
            setLoadError(e);
          }),
    [projectId],
  );
  useEffect(() => {
    if (session === null) return undefined;
    void session.reload();
    return () => session.dispose();
  }, [session]);

  const stream = `project:${projectId ?? ''}` as const;
  const run = async (work: () => Promise<void>): Promise<void> => {
    if (projectId === null || session === null) return;
    setError(null);
    try {
      await work();
      await session.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  const shown = shownVersion(versions, null);
  useEffect(() => {
    const onPaste = (e: Event): void => {
      if ((e as CustomEvent<string>).detail === id) openScriptPanel(id, { mode: 'paste' });
    };
    window.addEventListener(SCRIPT_PASTE_EVENT, onPaste);
    return () => window.removeEventListener(SCRIPT_PASTE_EVENT, onPaste);
  }, [id]);

  return (
    <ScriptNodeView
      nodeId={id}
      onOpen={() => openScriptPanel(id)}
      state={state}
      approval={approval}
      versions={versions}
      selectedId={null}
      error={error ?? loadError}
      counts={counts}
      skillCount={skillCount}
      selected={selected}
      lod={lod}
      onRetry={() => void run(async () => void (await getKine().command('node.retry', { id }, stream)))}
      onDuplicate={() =>
        void run(async () => {
          if (shown === undefined) return;
          await duplicateAndOpen((p) => getKine().command('script.duplicate', p, stream), id, shown.id);
        })
      }
    />
  );
}
