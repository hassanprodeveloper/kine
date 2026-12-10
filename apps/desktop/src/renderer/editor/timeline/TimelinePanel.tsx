// Timeline panel (E1-T03, DL-134 (2), (4)): the assembled film, read-only. Ruler with timecodes and scene flags, the main track with
// clip blocks, the playhead, zoom (slider, Fit, keys) and horizontal scroll. Editing is E3. Logic ported in this folder; parts are kit and tokens.
import { Magnet, Maximize2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useStore } from 'zustand';
import { kineStore } from '../../store';
import { IconButton, Slider, Text, ToggleButton } from '../../ui/kit';
import { ICON } from '../../ui/icon';
import { useEditor, useEditorStore } from '../store/context';
import { clipCount, projectDuration, sceneOf } from '../store/selectors';
import styles from './Timeline.module.css';
import { Placeholder } from './Placeholder';
import { ElementInteraction, type DragPreview } from './element-interaction';
import { nudgeCommand } from './ops/move';
import { displayTracks } from './placement/resolve';
import { SnapLine } from './SnapLine';
import { TimelineClip } from './TimelineClip';
import { TimelinePlayhead } from './TimelinePlayhead';
import { TimelineRuler } from './TimelineRuler';
import { clampZoom, fitZoom, sliderToZoom, timeToX, zoomIn, zoomOut, zoomToSlider } from './geometry';
import { FIT_GUTTER_PX, LABELS_COLUMN_WIDTH_PX, TRACK_GAP_PX } from './layout';
import { scrollToShowPlayhead } from './playhead-controller';
import { SeekController } from './seek-controller';
import { scrollAfterZoom, wheelZoomFactor } from './zoom-controller';

const OVERSCAN_PX = 240;

export default function TimelinePanel() {
  const project = useEditor((s) => s.project);
  const fps = useEditor((s) => s.fps);
  const currentTime = useEditor((s) => s.currentTime);
  const selectedIds = useEditor((s) => s.selectedIds);
  const snapping = useEditor((s) => s.snapping);
  const select = useEditor((s) => s.select);
  const store = useEditorStore();
  const seek = useEditor((s) => s.seek);
  const projectId = useStore(kineStore, (s) => s.ui.projectId) ?? '';

  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [userZoom, setUserZoom] = useState<number | null>(null);
  const pendingScroll = useRef<number | null>(null);

  const n = clipCount(project);
  const duration = projectDuration(project);
  const fit = fitZoom(duration, viewport - LABELS_COLUMN_WIDTH_PX - FIT_GUTTER_PX);
  const zoom = userZoom === null ? fit : clampZoom(userZoom, fit);
  const laneWidth = Math.ceil(timeToX(duration, zoom)) + FIT_GUTTER_PX;
  const laneViewport = Math.max(0, viewport - LABELS_COLUMN_WIDTH_PX);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el === null) return;
    const measure = () => setViewport(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [n > 0]);

  // Apply the scroll chosen with a zoom change once the wider content is laid out.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el !== null && pendingScroll.current !== null) {
      el.scrollLeft = pendingScroll.current;
      pendingScroll.current = null;
      setScrollLeft(el.scrollLeft);
    }
  }, [zoom]);

  const applyZoom = useCallback(
    (next: number) => {
      const z = clampZoom(next, fit);
      const el = scrollRef.current;
      const nextLane = Math.ceil(timeToX(duration, z)) + FIT_GUTTER_PX;
      const anchored = scrollAfterZoom({ previousZoom: zoom, zoom: z, minZoom: fit, scrollLeft: el?.scrollLeft ?? 0, playhead: currentTime, viewportWidth: laneViewport, contentWidth: nextLane });
      pendingScroll.current = scrollToShowPlayhead({ playhead: currentTime, zoom: z, scrollLeft: anchored, viewportWidth: laneViewport, contentWidth: nextLane });
      setUserZoom(z <= fit ? null : z);
    },
    [fit, zoom, duration, currentTime, laneViewport]
  );

  const live = useRef({ zoom, fps, duration });
  live.current = { zoom, fps, duration };
  const seekController = useMemo(
    () =>
      new SeekController({
        getZoom: () => live.current.zoom,
        getFps: () => live.current.fps,
        getDuration: () => live.current.duration,
        clientToContentX: (clientX) => {
          const el = scrollRef.current;
          if (el === null) return 0;
          return clientX - (el.getBoundingClientRect().left + el.clientLeft + LABELS_COLUMN_WIDTH_PX) + el.scrollLeft;
        },
        seek: (t) => useEditorSeekRef.current(t),
      }),
    []
  );
  const useEditorSeekRef = useRef(seek);
  useEditorSeekRef.current = seek;

  const [preview, setPreview] = useState<DragPreview | null>(null);
  const interaction = useMemo(
    () =>
      new ElementInteraction({
        project: () => store.getState().project,
        fps: () => store.getState().fps,
        zoom: () => live.current.zoom,
        playhead: () => store.getState().currentTime,
        snapping: () => store.getState().snapping,
        selectedIds: () => store.getState().selectedIds,
        trackIndexAt: (clientY) => {
          const rows = Array.from(scrollRef.current?.querySelectorAll<HTMLElement>('[data-track-row]') ?? []).map((r) => r.getBoundingClientRect());
          if (rows.length === 0 || clientY < rows[0]!.top) return -1;
          const at = rows.findIndex((r) => clientY <= r.bottom + TRACK_GAP_PX / 2);
          return at < 0 ? rows.length : at;
        },
        select: (id, mode) => store.getState().select(id, mode),
        execute: (cmd) => store.getState().execute(cmd),
        preview: setPreview,
      }),
    [store]
  );
  // Escape during a drag cancels it before the screen's own Escape (clear selection) sees the key.
  const dragging = preview !== null;
  useEffect(() => {
    if (!dragging) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      interaction.cancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dragging, interaction]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      if (selectedIds.length === 0) return;
      e.preventDefault();
      store.getState().execute(nudgeCommand({ ids: selectedIds, frames: (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1) }));
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      store.getState().selectAll();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'n' || e.key === 'N') store.getState().setSnapping(!store.getState().snapping);
    else if (e.key === '=' || e.key === '+') applyZoom(zoomIn(zoom, fit));
    else if (e.key === '-') applyZoom(zoomOut(zoom, fit));
    else if (e.key === '0') applyZoom(fit);
    else return;
    e.preventDefault();
  };

  const tracks = displayTracks(project).map((d) => d.track);
  const markers = project.markers;
  const sceneLabel = (id: string): string | null => {
    const scene = sceneOf(project, id);
    return markers.find((m) => m.sceneId === scene && scene !== null)?.label ?? null;
  };
  const sceneMarkers = markers.filter((m) => m.sceneId !== null).sort((a, b) => a.time - b.time);

  if (n === 0) return <Text className={styles.empty}>The timeline fills with the film&apos;s clips</Text>;

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <Slider
          className={`react-aria-Slider ${styles.zoom}`}
          label="Zoom"
          minValue={0}
          maxValue={1}
          step={0.05}
          value={zoomToSlider(zoom, fit)}
          onChange={(v) => applyZoom(sliderToZoom(v, fit))}
          formatOptions={{ style: 'percent', maximumFractionDigits: 0 }}
        />
        <IconButton icon={Maximize2} aria-label="Fit" onPress={() => applyZoom(fit)} />
        <ToggleButton aria-label="Snapping" variant="quiet" data-icon-only="" isSelected={snapping} onChange={(on) => store.getState().setSnapping(on)}>
          <Magnet size={ICON.size} strokeWidth={ICON.strokeWidth} aria-hidden />
        </ToggleButton>
        <Text className={styles.count}>{`${n} ${n === 1 ? 'clip' : 'clips'}`}</Text>
      </div>
      <div
        ref={scrollRef}
        role="group"
        aria-label="Timeline tracks"
        tabIndex={0}
        className={styles.scroll}
        onKeyDown={onKeyDown}
        onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
        onWheel={(e) => {
          if ((e.ctrlKey || e.metaKey) && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) applyZoom(zoom * wheelZoomFactor(e.deltaY, e.deltaMode));
        }}
      >
        <div className={styles.content} style={{ width: LABELS_COLUMN_WIDTH_PX + laneWidth }}>
          <div className={styles.row}>
            <div className={styles.head} />
            <TimelineRuler zoom={zoom} fps={fps} duration={duration} markers={sceneMarkers} from={scrollLeft - OVERSCAN_PX} to={scrollLeft + laneViewport + OVERSCAN_PX} seek={seekController} width={laneWidth} />
          </div>
          <div className={styles.row}>
            <div className={styles.head} />
            <div className={`${styles.lane} ${styles.scenes}`} style={{ width: laneWidth }}>
              {sceneMarkers.map((m, i) => {
                const end = sceneMarkers[i + 1]?.time ?? duration;
                return (
                  <Text key={m.id} className={styles.scene} style={{ left: timeToX(m.time, zoom), width: Math.max(0, timeToX(end - m.time, zoom)) }}>
                    {m.label}
                  </Text>
                );
              })}
            </div>
          </div>
          {tracks.map((t, index) => (
            <div key={t.id} className={styles.row}>
              <div className={styles.head}>
                <Text>{t === project.tracks.main ? 'Main' : t.name}</Text>
              </div>
              <div data-track-row={index} className={`${styles.lane} ${styles.track}`} style={{ width: laneWidth }}>
                {t.elements.map((el) =>
                  el.type === 'placeholder' ? (
                    <Placeholder key={el.id} element={el} left={timeToX(el.startTime, zoom)} width={Math.max(1, timeToX(el.duration, zoom))} scene={sceneLabel(el.id)} selected={selectedIds.includes(el.id)} onSelect={select} />
                  ) : (
                  <TimelineClip key={el.id} element={el} projectId={projectId} left={timeToX(el.startTime, zoom)} width={Math.max(1, timeToX(el.duration, zoom))} scene={sceneLabel(el.id)} selected={selectedIds.includes(el.id)} onSelect={select} interaction={interaction} drag={preview !== null && preview.ids.includes(el.id) ? { x: preview.offsetX, y: preview.offsetY } : null} />
                  )
                )}
              </div>
            </div>
          ))}
          {preview !== null && preview.snapTime !== null ? <SnapLine time={preview.snapTime} zoom={zoom} offset={LABELS_COLUMN_WIDTH_PX} /> : null}
          <TimelinePlayhead time={currentTime} zoom={zoom} offset={LABELS_COLUMN_WIDTH_PX} />
        </div>
      </div>
    </div>
  );
}
