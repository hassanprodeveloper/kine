// Script panel (DL-133 (2)): the docked right-slot panel opened by Open on the Script node. Version tabs and the whole
// script text; read-only once approved. ScriptPanelView is pure props; ScriptPanelLive owns its own script session (A-U13-2).
import { useEffect, useMemo, useState } from 'react';
import type { ScriptVersionEntry } from '@kine/schema';
import { Delayed } from '../../app/useDelayedFlag';
import { Badge } from '../../canvas/design/Badge';
import { getKine } from '../../kine';
import { Icon, ICONS } from '../../shell/icons';
import { closeScriptPanel, kineStore, setScriptPanelVersion, useEntity, useKine } from '../../store';
import { IconButton, Tab, TabList, TabPanel, Tabs } from '../../ui/kit';
import { createScriptSession, isScriptLocked, shownVersion } from '../ScriptNode';
import { previewRuns } from './preview';
import { APPROVED_BADGE, stateBadge } from './stateBadge';
import styles from './ScriptPanel.module.css';

export interface ScriptPanelViewProps {
  nodeId: string;
  state: string | undefined;
  approval: string | undefined;
  versions: readonly ScriptVersionEntry[];
  /** `scriptPanel.versionId`: the picked version; falls back to the node's shown version. */
  versionId: string | null;
  error: string | null;
  onSelect(versionId: string): void;
  onClose(): void;
}

export function ScriptPanelView({ nodeId, state, approval, versions, versionId, error, onSelect, onClose }: ScriptPanelViewProps) {
  const locked = isScriptLocked(approval, versions);
  const picked = versions.find((v) => v.id === versionId);
  const shown = picked ?? shownVersion(versions, null);
  return (
    <aside className="k-detail" aria-label="Script panel" data-node-id={nodeId}>
      <div className="k-inspector__head">
        <span className="k-inspector__title" data-panel="title">Script</span>
        {shown !== undefined ? <span className={styles['sub']}>{`v${shown.version}`}</span> : null}
        <Badge {...(locked ? APPROVED_BADGE : stateBadge(state))} />
        <IconButton aria-label="Close" icon={ICONS.x} onPress={onClose} />
      </div>
      <div className={styles['body']}>
        <Tabs selectedKey={shown?.id} onSelectionChange={(k) => onSelect(String(k))} className={`react-aria-Tabs ${styles['tabs']}`}>
          <TabList aria-label="Versions" className={`react-aria-TabList ${styles['tabList']}`}>
            {versions.map((v) => (
              <Tab key={v.id} id={v.id}>{`v${v.version}`}</Tab>
            ))}
          </TabList>
          {versions.map((v) => (
            <TabPanel key={v.id} id={v.id} className={`react-aria-TabPanel ${styles['tabPanel']}`}>
              {/* Never HTML (12 §1): React text plus <b> runs for sluglines and cues. */}
              <div className={`k-doc ${styles['text']}`} data-testid="script-panel-text">
                {v.text === undefined ? <Delayed>Loading…</Delayed> : previewRuns(v.text).map((r, i) => (r.strong === true ? <b key={i}>{r.text}</b> : r.text))}
              </div>
            </TabPanel>
          ))}
        </Tabs>
        {locked ? (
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
  const [error, setError] = useState<string | null>(null);
  const session = useMemo(
    () =>
      projectId === null
        ? null
        : createScriptSession(getKine(), projectId, kineStore.getState().streams[`project:${projectId}`] ?? null, (v, e) => {
            setVersions(v);
            setError(e);
          }),
    [projectId],
  );
  useEffect(() => {
    if (session === null) return undefined;
    void session.reload();
    return () => session.dispose();
  }, [session]);
  if (panel === null) return null;
  return (
    <ScriptPanelView
      nodeId={panel.nodeId}
      state={state}
      approval={approval}
      versions={versions}
      versionId={panel.versionId}
      error={error}
      onSelect={(id) => {
        setScriptPanelVersion(id);
        void session?.loadText(id);
      }}
      onClose={closeScriptPanelFocusOpen}
    />
  );
}
