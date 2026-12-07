// Script node (13 §4, 04 §7): paste, version picker, inline editor, Approve. After approval it renders the design
// ScriptNodeView (canvas-nodes.md, reference/canvas-full-pipeline.html): mono preview, counts, read-only note, Open.
// "Duplicate as new version" (W6, DL-69) copies the approved text into a new editable version. Header only below 40% zoom (C7).
// The pre-approval paste, picker and edit states have no design (Unspecified): today's controls, k-* only.
import { Delayed } from '../app/useDelayedFlag';
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { type Node, type NodeProps } from '@xyflow/react';
import { useLowDetail } from '../canvas/live/lod';
import type { ScriptVersionEntry } from '@kine/schema';
import type { KineClient } from '@kine/schema/client';
import { getKine } from '../kine';
import { kineStore, openScriptPanel, useEntity, useKine } from '../store';
import { Button, TextArea, ToggleButton, ToggleButtonGroup } from '../ui/kit';
import { SkillPickerView } from '../skills/SkillPicker';
import { compactLabel, selectedNames, useSkillSelection, type SkillScope } from '../skills/useSkillSelection';
import { openDestination } from '../store';
import { Badge } from '../canvas/design/Badge';
import { NodeFrame } from '../canvas/design/NodeFrame';
import { ScriptNodeView as ScriptNodeDesign } from '../canvas/design/ScriptNodeView';
import { previewRuns, scriptCounts } from './script/preview';
import { APPROVED_BADGE, stateBadge, stateFrame } from './script/stateBadge';
import { ScriptReview } from './script/ScriptReview';
import { TreatmentDialog } from '../treatment/TreatmentDialog';
import styles from './ScriptNode.module.css';

/** 13 §8: the editor is a heavy panel, loaded on first use. */
const ScriptEditor = lazy(() => import('./script/ScriptEditor'));

export type ScriptMode = 'view' | 'paste' | 'edit';

/** `idea.skip` (W5) asks the Script node to open in paste mode; `detail` is the Script node id. */
export const SCRIPT_PASTE_EVENT = 'kine:script-paste';

export interface ScriptNodeViewProps {
  state: string | undefined;
  approval: string | undefined;
  versions: readonly ScriptVersionEntry[];
  selectedId: string | null;
  mode: ScriptMode;
  draft: string;
  busy: boolean;
  error: string | null;
  /** Approved node: "N scenes", "N characters", "N locations" from the project snapshot. */
  counts?: readonly string[];
  /** Before approval: the Scenes skill picker beside Approve (11 §5, Q21). */
  skillPicker?: ReactNode;
  /** Approved node: how many skills were selected; shown as "N skills" when above 0, never names (11 §5). */
  skillCount?: number;
  /** React Flow selection: `k-node--selected`. */
  selected?: boolean;
  /** Below 40% zoom: the header only (C7). */
  lod?: boolean;
  onSelect(id: string): void;
  onMode(mode: ScriptMode): void;
  onDraft(text: string): void;
  onSave(): void;
  onApprove(): void;
  /** Approved: `script.duplicate` (W6). */
  onDuplicate?(): void;
  /** failed / interrupted: Retry in the footer (`node.retry`); the versions stay. */
  onRetry?(): void;
  /** The node id: `data-node-id` on the root, so closing the Script panel can focus its Open button. */
  nodeId?: string;
  /** Open: shows the Script panel (DL-133). */
  onOpen?(): void;
  /** Opens the Treatment dialog (V5-T13). */
  onTreatment?(): void;
  /** Mounts the script review section (V5-T14); off in static markup tests. */
  reviewSection?: boolean;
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
export function ScriptNodeView(p: ScriptNodeViewProps) {
  const locked = isScriptLocked(p.approval, p.versions);
  const shown = shownVersion(p.versions, p.selectedId);
  // Q-1-93: `ready` with no version is the empty "Paste" state, with no approval controls.
  const writing = shown === undefined || p.mode !== 'view';
  const editing = p.mode === 'edit';
  const frame = stateFrame(p.state);
  const openButton = p.onOpen !== undefined ? <Button size="sm" onPress={p.onOpen}>Open</Button> : null;
  if (locked) {
    // Read-only (W6): no picker, editor or approval controls; Open is drawn and inert (its target is Unspecified).
    const text = shown?.text;
    const nodeAttr = p.nodeId !== undefined ? { 'data-node-id': p.nodeId } : {};
    const design = (
      <ScriptNodeDesign
        badge={APPROVED_BADGE}
        preview={text === undefined ? [] : previewRuns(text)}
        counts={[...(p.counts ?? []), ...(p.skillCount !== undefined && p.skillCount > 0 ? [compactLabel(p.skillCount)] : [])]}
        locked
        {...(p.onDuplicate !== undefined ? { onDuplicate: p.onDuplicate } : { duplicate: false })}
        {...(p.onOpen !== undefined ? { onOpen: p.onOpen } : {})}
        previewClass={`${styles['preview']} nodrag nowheel`}
        selected={p.selected ?? false}
        lod={p.lod ?? false}
      />
    );
    // The Treatment action sits under the approved node (V5-T13); without a handler the markup is the design alone.
    if (p.onTreatment === undefined || (p.lod ?? false)) return <div data-testid="script-node" {...nodeAttr}>{design}</div>;
    return (
      <div data-testid="script-node" {...nodeAttr}>
        {design}
        <div className="nodrag" style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button size="sm" onPress={p.onTreatment}>Treatment</Button>
        </div>
      </div>
    );
  }
  const nodeAttr = p.nodeId !== undefined ? { 'data-node-id': p.nodeId } : {};
  return (
    <div data-testid="script-node" {...nodeAttr}>
      <NodeFrame
        kind="script"
        ports={{ in: true, out: true }}
        icon="script"
        title="Script"
        {...(shown !== undefined ? { sub: `v${shown.version}` } : {})}
        badge={stateBadge(p.state)}
        {...(frame !== undefined ? { frame } : {})}
        selected={p.selected ?? false}
        lod={p.lod ?? false}
      >
        <div className="k-node__body">
          {p.versions.length > 1 ? (
            <ToggleButtonGroup
              aria-label="Versions"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={shown === undefined ? [] : [shown.id]}
              onSelectionChange={(keys) => {
                const id = [...keys][0];
                if (id !== undefined) p.onSelect(String(id));
              }}
            >
              {p.versions.map((v) => (
                <ToggleButton key={v.id} id={v.id} variant="secondary">{`v${v.version}`}</ToggleButton>
              ))}
            </ToggleButtonGroup>
          ) : null}

          {writing && !editing ? (
            <div className="nodrag nowheel">
              <TextArea aria-label="Paste script" placeholder="Paste your script here" value={p.draft} isDisabled={p.busy} onChange={p.onDraft} />
            </div>
          ) : writing ? (
            <div className="nodrag nowheel">
              <Suspense fallback={<Delayed><div className="k-node__line">Loading editor…</div></Delayed>}>
                <ScriptEditor value={p.draft} disabled={p.busy} onChange={p.onDraft} />
              </Suspense>
            </div>
          ) : shown !== undefined ? (
            // Never HTML (12 §1): React text plus <b> runs for sluglines and cues (A-18). Whole text, bounded and scrolling.
            <div className={`${styles['preview']} nodrag nowheel`}>
              <div className="k-doc" data-testid="script-preview">
                {shown.text === undefined ? <Delayed>Loading…</Delayed> : previewRuns(shown.text).map((r, i) => (r.strong === true ? <b key={i}>{r.text}</b> : r.text))}
              </div>
            </div>
          ) : null}

          {p.error !== null ? (
            <div role="alert">
              <Badge tone="danger" icon="alert" label={p.error} />
            </div>
          ) : null}

          {shown !== undefined && !writing && p.reviewSection === true ? <ScriptReview /> : null}
        </div>

        {frame !== undefined && p.onRetry !== undefined ? (
          <div className="k-node__foot">
            <span className="k-spacer" />
            <Button variant="primary" size="sm" isDisabled={p.busy} onPress={p.onRetry}>
              Retry
            </Button>
          </div>
        ) : writing ? (
          <div className="k-node__foot">
            <span className="k-spacer" />
            <Button variant="primary" size="sm" isDisabled={p.busy || p.draft.trim() === ''} onPress={p.onSave}>
              {editing ? 'Save as new version' : 'Save script'}
            </Button>
            {shown !== undefined ? (
              <Button size="sm" isDisabled={p.busy} onPress={() => p.onMode('view')}>
                Cancel
              </Button>
            ) : null}
            {openButton}
          </div>
        ) : (
          <div className="k-node__foot">
            <span className="k-spacer" />
            {p.skillPicker}
            <Button variant="primary" size="sm" isDisabled={p.busy} onPress={p.onApprove}>
              Approve
            </Button>
            <Button size="sm" isDisabled={p.busy || shown?.text === undefined} onPress={() => p.onMode('edit')}>
              Edit
            </Button>
            <Button size="sm" isDisabled={p.busy} onPress={() => p.onMode('paste')}>
              Paste new
            </Button>
            {p.onTreatment !== undefined ? (
              <Button size="sm" onPress={p.onTreatment}>
                Treatment
              </Button>
            ) : null}
            {openButton}
          </div>
        )}
      </NodeFrame>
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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<ScriptMode>('view');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [treatmentOpen, setTreatmentOpen] = useState(false);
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
    setBusy(true);
    setError(null);
    try {
      await work();
      await session.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const shown = shownVersion(versions, selectedId);
  const changeMode = (m: ScriptMode): void => {
    setMode(m);
    setError(null);
    setDraft(m === 'edit' ? (shown?.text ?? '') : '');
  };
  useEffect(() => {
    const onPaste = (e: Event): void => {
      if ((e as CustomEvent<string>).detail === id) changeMode('paste');
    };
    window.addEventListener(SCRIPT_PASTE_EVENT, onPaste);
    return () => window.removeEventListener(SCRIPT_PASTE_EVENT, onPaste);
  });
  const select = (versionId: string): void => {
    setSelectedId(versionId);
    void session?.loadText(versionId);
  };

  return (
    <>
    <ScriptNodeView
      nodeId={id}
      onOpen={() => openScriptPanel(id)}
      state={state}
      onTreatment={() => setTreatmentOpen(true)}
      reviewSection
      approval={approval}
      versions={versions}
      selectedId={selectedId}
      mode={mode}
      draft={draft}
      busy={busy}
      error={error ?? loadError}
      counts={counts}
      skillCount={skillCount}
      skillPicker={<SkillPickerView label="Scenes skill" rows={skills.rows} names={skills.names} onToggle={skills.toggle} onManage={() => openDestination('skills')} />}
      selected={selected}
      lod={lod}
      onSelect={select}
      onMode={changeMode}
      onDraft={setDraft}
      onSave={() =>
        void run(async () => {
          const out = await getKine().command(mode === 'edit' ? 'script.edit' : 'script.paste', { text: draft }, stream);
          setSelectedId(out.versionId);
          setDraft('');
          setMode('view');
        })
      }
      onRetry={() => void run(async () => void (await getKine().command('node.retry', { id }, stream)))}
      onDuplicate={() =>
        void run(async () => {
          if (shown === undefined) return;
          const out = await getKine().command('script.duplicate', { versionId: shown.id }, stream);
          setSelectedId(out.versionId);
          setMode('view');
        })
      }
      onApprove={() =>
        void run(async () => {
          if (shown !== undefined) await getKine().command('script.approve', { versionId: shown.id }, stream);
        })
      }
    />
    {treatmentOpen && projectId !== null ? <TreatmentDialog projectId={projectId} onClose={() => setTreatmentOpen(false)} /> : null}
    </>
  );
}
