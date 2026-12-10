// Editor view shell (DL-134 (3)): a kit toolbar, the Media, Preview, Properties panels and the Timeline. The container creates the editor
// store, loads it (`editor.get`, first-open `editor.assemble`) and fills the four panel slots; later cards change only their slot file.
// `EditorScreenView` reads the slots from the store provider; the state is only what the frame shows.
import { useEffect, useMemo, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { getKine } from '../kine';
import { Delayed } from '../app/useDelayedFlag';
import { Redo2, Undo2 } from 'lucide-react';
import { actionForKey, isTypingTarget, shortcutCaps } from '../canvas/live/keys';
import { Button, Heading, IconButton, Keyboard, Text, Toolbar, Tooltip, TooltipTrigger } from '../ui/kit';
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
  /** Undo and Redo in the toolbar and on ⌘/Ctrl+Z (E3-T01b); absent in the loading frame. */
  history?: { canUndo: boolean; canRedo: boolean; onUndo(): void; onRedo(): void };
  /** Set when a user edit could not be saved; shows "Changes not saved" with Retry above the timeline. */
  saveError?: string | null;
  onRetrySave?(): void;
}

function HistoryButton({ label, action, icon, disabled, onPress }: { label: string; action: 'undo' | 'redo'; icon: typeof Undo2; disabled: boolean; onPress(): void }) {
  return (
    <TooltipTrigger>
      <IconButton icon={icon} aria-label={label} isDisabled={disabled} onPress={onPress} />
      <Tooltip>
        {label} <Keyboard>{shortcutCaps(action).join('')}</Keyboard>
      </Tooltip>
    </TooltipTrigger>
  );
}

function Panel({ label, className, children }: { label: string; className: string; children?: ReactNode }) {
  return (
    <section aria-label={label} className={`${styles.panel} ${className}`}>
      <Heading level={2} className={styles.title}>{label}</Heading>
      {children}
    </section>
  );
}

export function EditorScreenView({ state, toolbarStart, onRetry, onEscape, history, saveError, onRetrySave }: EditorScreenViewProps) {
  const ready = state.kind === 'ready';
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (history === undefined || isTypingTarget(e.target)) return;
    const action = actionForKey(e.nativeEvent);
    const ctrlY = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyY';
    const which = action === 'undo' || action === 'redo' ? action : ctrlY ? 'redo' : null;
    if (which === null) return;
    e.preventDefault();
    if (which === 'undo' ? history.canUndo : history.canRedo) (which === 'undo' ? history.onUndo : history.onRedo)();
  };
  return (
    <div role="region" aria-label="Video editor" data-testid="editor-screen" className={styles.root} onKeyDownCapture={(e) => e.key === 'Escape' && onEscape?.()} onKeyDown={onKeyDown}>
      <Toolbar aria-label="Editor" className={styles.toolbar}>{toolbarStart}
        {history === undefined ? null : (
          <>
            <HistoryButton label="Undo" action="undo" icon={Undo2} disabled={!history.canUndo} onPress={history.onUndo} />
            <HistoryButton label="Redo" action="redo" icon={Redo2} disabled={!history.canRedo} onPress={history.onRedo} />
          </>
        )}
        {ready ? <RebuildDialog /> : null}
      </Toolbar>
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
        <Panel label="Timeline" className={styles.timeline}>{ready ? (
            <>
              {saveError ? (
                <div role="alert" className={styles.alert}>
                  <Text className={styles.quiet}>Changes not saved</Text>
                  <Button onPress={() => onRetrySave?.()}>Retry</Button>
                </div>
              ) : null}
              <Offers />
              <TimelinePanel />
            </>
          ) : <Text className={styles.quiet}><Delayed>Loading…</Delayed></Text>}</Panel>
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
  const canUndo = useStore(store, (s) => s.canUndo);
  const canRedo = useStore(store, (s) => s.canRedo);
  const saveError = useStore(store, (s) => s.saveError);
  const state: EditorScreenState = status === 'error' ? { kind: 'error', message: error ?? 'Could not load the editor' } : { kind: status };
  return (
    <EditorStoreProvider store={store}>
      <EditorScreenView state={state} {...(toolbarStart === undefined ? {} : { toolbarStart })} onRetry={() => void store.getState().load()} onEscape={() => store.getState().select(null)}
        history={{ canUndo, canRedo, onUndo: () => store.getState().undo(), onRedo: () => store.getState().redo() }}
        saveError={saveError}
        onRetrySave={() => store.getState().retrySave()}
      />
    </EditorStoreProvider>
  );
}
