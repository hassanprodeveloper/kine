// Editor view shell (DL-134 (3)): a kit toolbar, the Media, Preview and Properties panels and the Timeline. It loads `editor.get`
// and shows the empty state; nothing is edited yet. `EditorScreenView` is pure props; `EditorScreen` fetches.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { getKine } from '../kine';
import { Delayed } from '../app/useDelayedFlag';
import { Button, Heading, Text, Toolbar } from '../ui/kit';
import styles from './EditorScreen.module.css';

export type EditorScreenState = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; clipCount: number; fps: number };

export interface EditorScreenViewProps {
  state: EditorScreenState;
  toolbarStart?: ReactNode;
  onRetry(): void;
}

function Panel({ label, className, line, children }: { label: string; className: string; line?: ReactNode; children?: ReactNode }) {
  return (
    <section aria-label={label} className={`${styles.panel} ${className}`}>
      <Heading level={2} className={styles.title}>{label}</Heading>
      {line === undefined ? null : <Text className={styles.quiet}>{line}</Text>}
      {children}
    </section>
  );
}

export function EditorScreenView({ state, toolbarStart, onRetry }: EditorScreenViewProps) {
  let timeline: ReactNode;
  if (state.kind === 'loading') timeline = <Delayed>Loading…</Delayed>;
  else if (state.kind === 'ready') timeline = state.clipCount === 0 ? "The timeline fills with the film's clips" : `${state.clipCount} ${state.clipCount === 1 ? 'clip' : 'clips'}`;
  else timeline = undefined;
  return (
    <div role="region" aria-label="Video editor" data-testid="editor-screen" className={styles.root}>
      <Toolbar aria-label="Editor" className={styles.toolbar}>{toolbarStart}</Toolbar>
      <div className={styles.middle}>
        <Panel label="Media" className={styles.media} line="No media yet" />
        <Panel label="Preview" className={styles.preview} line="Nothing to play yet" />
        <Panel label="Properties" className={styles.properties} line="Select a clip to see its properties" />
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
        <Panel label="Timeline" className={styles.timeline} line={timeline} />
      )}
    </div>
  );
}

export default function EditorScreen({ projectId, toolbarStart }: { projectId: string; toolbarStart?: ReactNode }) {
  const [state, setState] = useState<EditorScreenState>({ kind: 'loading' });
  const load = useCallback((): void => {
    setState({ kind: 'loading' });
    getKine()
      .query('editor.get', {}, `project:${projectId}`)
      .then(
        (r) => {
          const { main, overlay, audio } = r.project.tracks;
          const clipCount = [main, ...overlay, ...audio].reduce((n, t) => n + t.elements.length, 0);
          setState({ kind: 'ready', clipCount, fps: r.fps });
        },
        (e: unknown) => setState({ kind: 'error', message: e instanceof Error ? e.message : 'Could not load the editor' }),
      );
  }, [projectId]);
  useEffect(load, [load]);
  return <EditorScreenView state={state} {...(toolbarStart === undefined ? {} : { toolbarStart })} onRetry={load} />;
}
