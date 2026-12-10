// Editor view shell (DL-134 (3)): a kit toolbar, the Media, Preview, Properties panels and the Timeline. The container creates the editor
// store, loads it (`editor.get`, first-open `editor.assemble`) and fills the four panel slots; later cards change only their slot file.
// `EditorScreenView` reads the slots from the store provider; the state is only what the frame shows.
import { useEffect, useMemo, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { getKine } from '../kine';
import { Delayed } from '../app/useDelayedFlag';
import { Button, Heading, Text, Toolbar } from '../ui/kit';
import styles from './EditorScreen.module.css';
import MediaPanel from './panels/MediaPanel';
import PropertiesPanel from './panels/PropertiesPanel';
import PreviewPanel from './preview/PreviewPanel';
import { EditorStoreProvider } from './store/context';
import { createEditorStore } from './store/editor-store';
import Offers from './sync/Offers';
import RebuildDialog from './sync/RebuildDialog';
import { startLiveSync } from './sync/live-sync';
import TimelinePanel from './timeline/TimelinePanel';

export type EditorScreenState = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready' };

export interface EditorScreenViewProps {
  state: EditorScreenState;
  toolbarStart?: ReactNode;
  onRetry(): void;
  /** Escape with focus in the editor clears the selection (E1-T05). */
  onEscape?(): void;
}

function Panel({ label, className, children }: { label: string; className: string; children?: ReactNode }) {
  return (
    <section aria-label={label} className={`${styles.panel} ${className}`}>
      <Heading level={2} className={styles.title}>{label}</Heading>
      {children}
    </section>
  );
}

export function EditorScreenView({ state, toolbarStart, onRetry, onEscape }: EditorScreenViewProps) {
  const ready = state.kind === 'ready';
  return (
    <div role="region" aria-label="Video editor" data-testid="editor-screen" className={styles.root} onKeyDownCapture={(e) => e.key === 'Escape' && onEscape?.()}>
      <Toolbar aria-label="Editor" className={styles.toolbar}>{toolbarStart}{ready ? <RebuildDialog /> : null}</Toolbar>
      <div className={styles.middle}>
        <Panel label="Media" className={styles.media}>{ready ? <MediaPanel /> : <Text className={styles.quiet}>No media yet</Text>}</Panel>
        <Panel label="Preview" className={styles.preview}>{ready ? <PreviewPanel /> : <Text className={styles.quiet}>Nothing to play yet</Text>}</Panel>
        <Panel label="Properties" className={styles.properties}>{ready ? <PropertiesPanel /> : <Text className={styles.quiet}>Select a clip to see its properties</Text>}</Panel>
      </div>
      {state.kind === 'error' ? (
        <section aria-label="Timeline" className={`${styles.panel} ${styles.timeline}`}>
          <Heading level={2} className={styles.title}>Timeline</Heading>
          <div role="alert" className={styles.alert}>
            <Text className={styles.quiet}>{state.message}</Text>
            <Button onPress={onRetry}>Retry</Button>
          </div>
        </section>
      ) : (
        <Panel label="Timeline" className={styles.timeline}>{ready ? <><Offers /><TimelinePanel /></> : <Text className={styles.quiet}><Delayed>Loading…</Delayed></Text>}</Panel>
      )}
    </div>
  );
}

export default function EditorScreen({ projectId, toolbarStart }: { projectId: string; toolbarStart?: ReactNode }) {
  const store = useMemo(() => createEditorStore(getKine(), projectId), [projectId]);
  useEffect(() => {
    void store.getState().load();
  }, [store]);
  const status = useStore(store, (s) => s.status);
  // Film events keep the timeline in sync (E2-T03b); the first flush waits for the editor to be ready.
  useEffect(() => (status === 'ready' ? startLiveSync(getKine(), store, projectId) : undefined), [store, projectId, status]);
  const error = useStore(store, (s) => s.error);
  const state: EditorScreenState = status === 'error' ? { kind: 'error', message: error ?? 'Could not load the editor' } : { kind: status };
  return (
    <EditorStoreProvider store={store}>
      <EditorScreenView state={state} {...(toolbarStart === undefined ? {} : { toolbarStart })} onRetry={() => void store.getState().load()} onEscape={() => store.getState().select(null)} />
    </EditorStoreProvider>
  );
}
