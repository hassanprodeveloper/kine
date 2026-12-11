// The Preview panel (DL-134 (2)): the stage on a canvas, a transport toolbar and a timecode. The slot filled by E1-T04. Transport keys: `shortcuts/useEditorKeys.ts` (E3-T05).
import { defaultTextStyle, formatTimecode, ticksPerFrame, type EditorElement, type EditorTransform } from '@kine/schema';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { useStore } from 'zustand';
import { kineStore } from '../../store';
import { IconButton, Text, Toolbar } from '../../ui/kit';
import { PlaybackManager, type StoreLike } from '../playback/playback-manager';
import { useEditor } from '../store/context';
import type { EditorState } from '../store/editor-store';
import { measureTextElement, getTextMeasurementContext } from '../render/text/measure';
import { clipCount, elementById, projectDuration } from '../store/selectors';
import TransformHandles from './TransformHandles';
import { elementBounds, isVisual, type BoundsSources } from './transform/bounds';
import { screenToStage } from './transform/coords';
import { hitTest } from './transform/hit-test';
import styles from './PreviewPanel.module.css';

const WIDTH = 1280;

export default function PreviewPanel() {
  const state = useEditor((s) => s);
  const { project, currentTime, playing, fps, aspect, seek, setPlaying } = state;
  const projectId = useStore(kineStore, (s) => s.ui.projectId) ?? '';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const managerRef = useRef<PlaybackManager | null>(null);
  const suppressClick = useRef(false);
  const [override, setOverride] = useState<{ id: string; transform: EditorTransform } | null>(null);
  const [, setSizesVersion] = useState(0);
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
    manager.onDrawn = () => setSizesVersion((v) => v + 1);
    managerRef.current = manager;
    return () => {
      managerRef.current = null;
      manager.dispose();
    };
  }, [projectId]);

  const duration = projectDuration(project);
  const empty = clipCount(project) === 0;
  const step = ticksPerFrame(fps);

  const height = Math.round(WIDTH / aspect);
  const stage = { width: WIDTH, height };
  const sources = useMemo<BoundsSources>(
    () => ({
      sourceSize: (assetId) => managerRef.current?.sourceSize(assetId) ?? null,
      textRect: (e, st) => measureTextElement({ content: e.content, style: e.style ?? defaultTextStyle(), canvasHeight: st.height, ctx: getTextMeasurementContext() }).visualRect,
    }),
    [],
  );
  const onTransient = (id: string, transform: EditorTransform | null) => {
    setOverride(transform === null ? null : { id, transform });
    managerRef.current?.setTransformOverride(id, transform);
  };

  // The handles show for the primary selected visual element that is drawn at the playhead, and never while playing (A-E6-10).
  const selected = state.selectedId === null ? undefined : elementById(project, state.selectedId);
  const shown =
    selected !== undefined && isVisual(selected) && selected.hidden !== true && !playing && currentTime >= selected.startTime && currentTime < selected.startTime + selected.duration &&
    [project.tracks.main, ...project.tracks.overlay].some((t) => !t.hidden && t.elements.some((e) => e.id === selected.id));
  const live: EditorElement | undefined = shown && override !== null && override.id === selected.id ? ({ ...selected, transform: override.transform } as EditorElement) : selected;
  const onStageClick = (e: MouseEvent<HTMLDivElement>) => {
    if (suppressClick.current || stageRef.current === null) return;
    const p = screenToStage({ x: e.clientX, y: e.clientY }, stageRef.current.getBoundingClientRect(), stage);
    state.select(hitTest(project, currentTime, p, stage, sources));
  };
  return (
    <div className={styles.root}>
      {empty ? <Text className={styles.quiet}>Nothing to play yet</Text> : null}
      <div className={styles.well}>
        <div ref={stageRef} className={styles.stage} style={{ '--aspect': String(aspect) } as CSSProperties} onClick={onStageClick}>
          <canvas ref={canvasRef} role="img" aria-label="Preview" width={WIDTH} height={height} className={styles.canvas} data-frame-time="0" />
          {shown && live !== undefined ? <TransformHandles element={live} bounds={elementBounds(live, stage, sources, override !== null && override.id === live.id ? undefined : currentTime)} stage={stage} stageRef={stageRef} onTransient={onTransient} suppressClick={suppressClick} /> : null}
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
