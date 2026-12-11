// The Preview panel (DL-134 (2)): the stage on a canvas, a transport toolbar and a timecode. The slot filled by E1-T04. Transport keys: `shortcuts/useEditorKeys.ts` (E3-T05).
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
