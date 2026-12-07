// Script panel (DL-133 (2)): the docked right-slot panel opened by Open on the Script node. Version tabs and the whole
// script text, the review and approval controls (DL-133 (2), U13-T02); read-only once approved. ScriptPanelView is pure props;
// ScriptPanelLive owns its own script session (A-U13-2) and the commands the Script node used to send.
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ScriptVersionEntry } from '@kine/schema';
import { Delayed } from '../../app/useDelayedFlag';
import { Badge } from '../../canvas/design/Badge';
import { getKine } from '../../kine';
import { Icon, ICONS } from '../../shell/icons';
import { closeScriptPanel, kineStore, openDestination, openScriptPanel, useEntity, useKine } from '../../store';
import { Button, IconButton, Tab, TabList, TabPanel, Tabs, TextArea } from '../../ui/kit';
import { SkillPickerView } from '../../skills/SkillPicker';
import { useSkillSelection } from '../../skills/useSkillSelection';
import { TreatmentDialog } from '../../treatment/TreatmentDialog';
import { createScriptSession, isScriptLocked, scriptSkillScope, shownVersion, type ScriptMode } from '../ScriptNode';
import { ScriptReview } from './ScriptReview';
import { previewRuns } from './preview';
import { APPROVED_BADGE, stateBadge } from './stateBadge';
import styles from './ScriptPanel.module.css';

/** 13 §8: the editor is a heavy panel, loaded on first use. */
const ScriptEditor = lazy(() => import('./ScriptEditor'));

export interface ScriptPanelViewProps {
  nodeId: string;
  state: string | undefined;
  approval: string | undefined;
  versions: readonly ScriptVersionEntry[];
  /** `scriptPanel.versionId`: the picked version; falls back to the node's shown version. */
  versionId: string | null;
  error: string | null;
  mode?: ScriptMode;
  draft?: string;
  busy?: boolean;
  /** The Scenes skill picker beside Approve (11 §5, Q21). */
  skillPicker?: ReactNode;
  /** The script review section; mounted by the live panel only. */
  review?: ReactNode;
  onSelect(versionId: string): void;
  onClose(): void;
  onMode?(mode: ScriptMode): void;
  onDraft?(text: string): void;
  onSave?(): void;
  onApprove?(): void;
  onTreatment?(): void;
}

export function ScriptPanelView({ nodeId, state, approval, versions, versionId, error, mode = 'view', draft = '', busy = false, skillPicker, review, onSelect, onClose, onMode, onDraft, onSave, onApprove, onTreatment }: ScriptPanelViewProps) {
  const locked = isScriptLocked(approval, versions);
  const picked = versions.find((v) => v.id === versionId);
  const shown = picked ?? shownVersion(versions, null);
  // An approved version is read-only even when a newer draft exists (DL-69).
  const readOnly = locked || (shown?.approvedAt !== null && shown?.approvedAt !== undefined);
  // Q-1-93: no version is the empty "Paste" state; a locked node never writes.
  const writing = !readOnly && (shown === undefined || mode !== 'view');
  const editing = mode === 'edit' && shown !== undefined;
  const waiting = mode === 'edit' && versionId !== null && picked === undefined;
  const editor = waiting ? (
    <Delayed><div className="k-node__line">Loading editor…</div></Delayed>
  ) : editing ? (
    <Suspense fallback={<Delayed><div className="k-node__line">Loading editor…</div></Delayed>}>
      <ScriptEditor value={draft} disabled={busy} onChange={onDraft ?? (() => undefined)} />
    </Suspense>
  ) : (
    <TextArea aria-label="Paste script" placeholder="Paste your script here" value={draft} isDisabled={busy} onChange={onDraft ?? (() => undefined)} />
  );
  return (
    <aside className="k-detail" aria-label="Script panel" data-node-id={nodeId}>
      <div className="k-inspector__head">
        <span className="k-inspector__title" data-panel="title">Script</span>
        {shown !== undefined ? <span className={styles['sub']}>{`v${shown.version}`}</span> : null}
        <Badge {...(locked ? APPROVED_BADGE : stateBadge(state))} />
        <IconButton aria-label="Close" icon={ICONS.x} onPress={onClose} />
      </div>
      <div className={styles['body']}>
        {versions.length === 0 && writing ? editor : null}
        {versions.length > 0 ? <Tabs selectedKey={shown?.id} onSelectionChange={(k) => onSelect(String(k))} className={`react-aria-Tabs ${styles['tabs']}`}>
          <TabList aria-label="Versions" className={`react-aria-TabList ${styles['tabList']}`}>
            {versions.map((v) => (
              <Tab key={v.id} id={v.id}>{`v${v.version}`}</Tab>
            ))}
          </TabList>
          {versions.map((v) => (
            <TabPanel key={v.id} id={v.id} className={`react-aria-TabPanel ${styles['tabPanel']}`}>
              {/* Never HTML (12 §1): React text plus <b> runs for sluglines and cues. */}
              {writing && v.id === shown?.id ? (
                editor
              ) : (
                <div className={`k-doc ${styles['text']}`} data-testid="script-panel-text">
                  {v.text === undefined ? <Delayed>Loading…</Delayed> : previewRuns(v.text).map((r, i) => (r.strong === true ? <b key={i}>{r.text}</b> : r.text))}
                </div>
              )}
            </TabPanel>
          ))}
        </Tabs> : null}
        {readOnly ? (
          <div className="k-node__line">
            <Icon name="lock" size={12} aria-label="Script locked" />
            Read-only after approval. Duplicate to change the story.
          </div>
        ) : null}
        {error !== null ? (
          <div role="alert">
            <Badge tone="danger" icon="alert" label={error} />
          </div>
        ) : null}
        {writing ? (
          <div className={styles['row']}>
            <Button variant="primary" isDisabled={busy || draft.trim() === ''} onPress={onSave}>
              {editing ? 'Save as new version' : 'Save script'}
            </Button>
            {shown !== undefined ? (
              <Button isDisabled={busy} onPress={() => onMode?.('view')}>
                Cancel
              </Button>
            ) : null}
          </div>
        ) : !readOnly ? (
          <div className={styles['row']}>
            {skillPicker}
            <Button variant="primary" isDisabled={busy} onPress={onApprove}>
              Approve
            </Button>
            <Button isDisabled={busy || shown?.text === undefined} onPress={() => onMode?.('edit')}>
              Edit
            </Button>
            <Button isDisabled={busy} onPress={() => onMode?.('paste')}>
              Paste new
            </Button>
          </div>
        ) : null}
        {shown !== undefined && onTreatment !== undefined ? (
          <div className={styles['row']}>
            <Button onPress={onTreatment}>Treatment</Button>
          </div>
        ) : null}
        {shown !== undefined && mode === 'view' ? review : null}
      </div>
    </aside>
  );
}

/** Closes the panel and, once it has unmounted, focuses the Open button of the node it was opened from (DL-133 (4)). */
export function closeScriptPanelFocusOpen(): void {
  const nodeId = kineStore.getState().ui.scriptPanel?.nodeId;
  closeScriptPanel();
  if (nodeId === undefined) return;
  requestAnimationFrame(() => {
    const node = [...document.querySelectorAll<HTMLElement>('[data-testid="script-node"]')].find((n) => n.dataset['nodeId'] === nodeId);
    const open = node === undefined ? undefined : [...node.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent?.trim() === 'Open');
    open?.focus();
  });
}

export function ScriptPanelLive() {
  const panel = useKine((s) => s.ui.scriptPanel);
  const projectId = useKine((s) => s.ui.projectId);
  const nodeId = panel?.nodeId ?? '';
  const state = useEntity<{ state?: string }, string | undefined>('nodes', nodeId, (n) => n?.state);
  const approval = useEntity<{ approval?: string }, string | undefined>('nodes', nodeId, (n) => n?.approval);
  const [versions, setVersions] = useState<ScriptVersionEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [treatmentOpen, setTreatmentOpen] = useState(false);
  const skills = useSkillSelection(scriptSkillScope(projectId ?? '', nodeId));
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
  // A version the panel has not loaded yet (a Duplicate from the node, DL-133 (3)): reload once, then the editor seeds from it.
  const wantId = panel?.versionId ?? null;
  const wantMode = panel?.mode ?? 'view';
  const wantText = wantId === null ? undefined : versions.find((v) => v.id === wantId)?.text;
  const reloaded = useRef<string | null>(null);
  useEffect(() => {
    if (session === null || wantId === null || reloaded.current === wantId || versions.some((v) => v.id === wantId)) return;
    reloaded.current = wantId;
    void session.reload();
  }, [session, wantId, versions]);
  const seeded = useRef<string | null>(null);
  useEffect(() => {
    if (wantMode !== 'edit') {
      seeded.current = null;
      return;
    }
    if (wantId === null || wantText === undefined || seeded.current === wantId) return;
    seeded.current = wantId;
    setDraft(wantText);
  }, [wantMode, wantId, wantText]);
  if (panel === null) return null;
  const stream = `project:${projectId ?? ''}` as const;
  const mode = panel.mode;
  const shown = versions.find((v) => v.id === panel.versionId) ?? shownVersion(versions, null);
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
  const changeMode = (m: ScriptMode): void => {
    setError(null);
    setDraft(m === 'edit' ? (shown?.text ?? '') : '');
    openScriptPanel(panel.nodeId, { versionId: panel.versionId, mode: m });
  };
  return (
    <>
      <ScriptPanelView
        nodeId={panel.nodeId}
        state={state}
        approval={approval}
        versions={versions}
        versionId={panel.versionId}
        error={error ?? loadError}
        mode={mode}
        draft={draft}
        busy={busy}
        skillPicker={<SkillPickerView label="Scenes skill" rows={skills.rows} names={skills.names} onToggle={skills.toggle} onManage={() => openDestination('skills')} />}
        review={<ScriptReview />}
        onSelect={(id) => {
          openScriptPanel(panel.nodeId, { versionId: id, mode });
          void session?.loadText(id);
        }}
        onClose={closeScriptPanelFocusOpen}
        onMode={changeMode}
        onDraft={setDraft}
        onSave={() =>
          void run(async () => {
            const out = await getKine().command(mode === 'edit' ? 'script.edit' : 'script.paste', { text: draft }, stream);
            setDraft('');
            openScriptPanel(panel.nodeId, { versionId: out.versionId, mode: 'view' });
          })
        }
        onApprove={() =>
          void run(async () => {
            if (shown !== undefined) await getKine().command('script.approve', { versionId: shown.id }, stream);
          })
        }
        onTreatment={() => setTreatmentOpen(true)}
      />
      {treatmentOpen && projectId !== null ? <TreatmentDialog projectId={projectId} onClose={() => setTreatmentOpen(false)} /> : null}
    </>
  );
}
