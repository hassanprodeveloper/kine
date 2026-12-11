// The Preview panel (DL-134 (2)): the stage on a canvas, a transport toolbar and a timecode. The slot filled by E1-T04.
import { formatTimecode, ticksPerFrame } from '@kine/schema';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { useStore } from 'zustand';
import { kineStore } from '../../store';
import { IconButton, Text, Toolbar } from '../../ui/kit';
import { clipAt } from '../playback/resolve';
import { PlaybackManager, type StoreLike } from '../playback/playback-manager';
import { useEditor } from '../store/context';
import type { EditorState } from '../store/editor-store';
import { clipCount, projectDuration } from '../store/selectors';
import styles from './PreviewPanel.module.css';

const WIDTH = 1280;
const TEXT_FIELDS = ['textarea', '[contenteditable="true"]', '[role="textbox"]', '[role="slider"]', '[role="toolbar"]', '[role=dialog]', '[role="combobox"]'].join(', ');

/** Keys act when focus is in the editor region (or nowhere) and not in a text field, slider or toolbar. */
export function keyApplies(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target.closest(TEXT_FIELDS) !== null) return false;
  return target === document.body || target.closest('[data-testid="editor-screen"]') !== null;
}

export default function PreviewPanel() {
  const state = useEditor((s) => s);
  const { project, currentTime, playing, fps, aspect, seek, setPlaying } = state;
  const projectId = useStore(kineStore, (s) => s.ui.projectId) ?? '';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef<EditorState>(state);
  const listeners = useRef(new Set<(s: EditorState) => void>());
  latest.current = state;

  useEffect(() => {
    for (const l of listeners.current) l(state);
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const host: StoreLike = {
      getState: () => latest.current,
      subscribe(fn) {
        listeners.current.add(fn);
        return () => void listeners.current.delete(fn);
      },
    };
    const manager = new PlaybackManager(host, projectId, canvas);
    return () => manager.dispose();
  }, [projectId]);

  const duration = projectDuration(project);
  const empty = clipCount(project) === 0;
  const step = ticksPerFrame(fps);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (empty || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !keyApplies(e.target)) return;
      const s = latest.current;
      if (e.key === ' ') s.setPlaying(!s.playing);
      else if (e.key === 'ArrowLeft') s.seek(s.currentTime - ticksPerFrame(s.fps));
      else if (e.key === 'ArrowRight') s.seek(s.currentTime + ticksPerFrame(s.fps));
      else if (e.key === 'Home') s.seek(0);
      else if (e.key === 'End') s.seek(projectDuration(s.project));
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [empty]);

  const hit = clipAt(project, currentTime);
  const drawnAsset = hit !== null && 'assetId' in hit.element ? hit.element.assetId : '';
  const height = Math.round(WIDTH / aspect);
  return (
    <div className={styles.root}>
      {empty ? <Text className={styles.quiet}>Nothing to play yet</Text> : null}
      <div className={styles.well}>
        <div className={styles.stage} style={{ '--aspect': String(aspect) } as CSSProperties}>
          <canvas ref={canvasRef} role="img" aria-label="Preview" width={WIDTH} height={height} className={styles.canvas} data-frame-time="0" data-frame-asset={drawnAsset} />
        </div>
      </div>
      <Toolbar aria-label="Playback" className={styles.transport}>
        <IconButton icon={ChevronLeft} aria-label="Previous frame" isDisabled={empty} onPress={() => seek(currentTime - step)} />
        <IconButton icon={playing ? Pause : Play} aria-label={playing ? 'Pause' : 'Play'} isDisabled={empty} onPress={() => setPlaying(!playing)} />
        <IconButton icon={ChevronRight} aria-label="Next frame" isDisabled={empty} onPress={() => seek(currentTime + step)} />
        <Text className={styles.timecode} aria-label="Timecode">
          {formatTimecode(currentTime, fps)} / {formatTimecode(duration, fps)}
        </Text>
      </Toolbar>
    </div>
  );
}
