// Timeline panel (E1-T03, DL-134 (2), (4)): the assembled film, read-only. Ruler with timecodes and scene flags, the main track with
// clip blocks, the playhead, zoom (slider, Fit, keys) and horizontal scroll. Editing is E3. Logic ported in this folder; parts are kit and tokens.
import { ArrowLeftToLine, Magnet, Maximize2, Plus, Scissors, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactElement } from 'react';
import { useStore } from 'zustand';
import { kineStore } from '../../store';
import { IconButton, Keyboard, MenuItem, Menu, MenuTrigger, Slider, Text, ToggleButton, Tooltip, TooltipTrigger } from '../../ui/kit';
import { ICON } from '../../ui/icon';
import { useEditor, useEditorStore } from '../store/context';
import { allElements, clipCount, projectDuration, sceneOf } from '../store/selectors';
import styles from './Timeline.module.css';
import { Placeholder } from './Placeholder';
import { ElementInteraction, type DragPreview } from './element-interaction';
import { ResizeInteraction, type ResizePreview } from './resize-interaction';
import { EditorContextMenu, type ContextMenuState } from '../shortcuts/EditorContextMenu';
import { capsText, isMenuKey, type EditorAction } from '../shortcuts/keymap';
import { displayTracks } from './placement/resolve';
import { ticksPerFrame } from '@kine/schema';
import { SnapLine } from './SnapLine';
import { TimelineClip } from './TimelineClip';
import { TimelinePlayhead } from './TimelinePlayhead';
import { TrackHeader } from './TrackHeader';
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
  const ripple = useEditor((s) => s.ripple);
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
  const [resizePreview, setResizePreview] = useState<ResizePreview | null>(null);
  const resize = useMemo(
    () =>
      new ResizeInteraction({
        project: () => store.getState().project,
        fps: () => store.getState().fps,
        zoom: () => live.current.zoom,
        playhead: () => store.getState().currentTime,
        snapping: () => store.getState().snapping,
        selectedIds: () => store.getState().selectedIds,
        select: (id) => store.getState().select(id),
        trim: (ids, side, delta) => store.getState().trim(ids, side, delta),
        preview: setResizePreview,
      }),
    [store]
  );
  const onNudgeEdge = (id: string) => (side: 'left' | 'right', frames: number) => {
    const { selectedIds: sel, fps: f } = store.getState();
    store.getState().trim(sel.includes(id) ? sel : [id], side, frames * ticksPerFrame(f));
  };
  // Escape during a drag cancels it before the screen's own Escape (clear selection) sees the key.
  const dragging = preview !== null || resizePreview !== null;
  useEffect(() => {
    if (!dragging) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      interaction.cancel();
      resize.cancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dragging, interaction, resize]);

  /** The deleted clip held the focus; keep the keys (undo) working by moving it to the track area. */
  const deleteAndRefocus = () => {
    store.getState().deleteSelected();
    scrollRef.current?.focus();
  };
  // The key dispatcher (`shortcuts/useEditorKeys.ts`) owns every key; the panel lends it its zoom and focus (E3-T05).
  const bridge = useRef({ zoomIn: () => {}, zoomOut: () => {}, zoomFit: () => {} });
  bridge.current = { zoomIn: () => applyZoom(zoomIn(zoom, fit)), zoomOut: () => applyZoom(zoomOut(zoom, fit)), zoomFit: () => applyZoom(fit) };
  useEffect(() => {
    store.getState().setTimelineBridge({
      zoomIn: () => bridge.current.zoomIn(),
      zoomOut: () => bridge.current.zoomOut(),
      zoomFit: () => bridge.current.zoomFit(),
      refocus: () => {
        const el = scrollRef.current;
        if (el !== null && el.contains(document.activeElement)) el.focus();
      }
    });
    return () => store.getState().setTimelineBridge(null);
  }, [store]);

  // Context menus (A-E3-15): right-click, Shift+F10 or the ContextMenu key. The WebKit menu never shows in the timeline.
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const menuAt = (from: Element, x: number, y: number): ContextMenuState => {
    const group = scrollRef.current as HTMLElement;
    const marker = from.closest<HTMLElement>('[data-marker-id]');
    const head = from.closest<HTMLElement>('[data-track-id]');
    const clip = from.closest<HTMLElement>('[data-start]');
    const key = from.closest<HTMLElement>('[data-keyframe-time]');
    if (key !== null && clip !== null) return { x, y, restore: key, target: { kind: 'keyframe', elementId: clip.dataset['clipId'] as string, time: Number(key.dataset['keyframeTime']) } };
    if (marker !== null) return { x, y, restore: marker, target: { kind: 'marker', markerId: marker.dataset['markerId'] as string } };
    if (head !== null) return { x, y, restore: head.querySelector<HTMLElement>('button') ?? group, target: { kind: 'track', trackId: head.dataset['trackId'] as string } };
    if (clip !== null) {
      const id = clip.dataset['clipId'];
      if (id !== undefined && !store.getState().selectedIds.includes(id)) store.getState().select(id);
      return { x, y, restore: clip, target: { kind: 'clip' } };
    }
    return { x, y, restore: group, target: { kind: 'lane' } };
  };
  const onContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const group = scrollRef.current;
    if (group === null || !(e.target instanceof Element) || !group.contains(e.target)) return;
    setMenu(menuAt(e.target, e.clientX, e.clientY));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!isMenuKey(e.nativeEvent) || !(e.target instanceof Element)) return;
    e.preventDefault();
    const r = e.target.getBoundingClientRect();
    setMenu(menuAt(e.target, r.left, e.target === e.currentTarget ? r.top + 24 : r.bottom));
  };
  /** A header button with its key in the tooltip (E3-T05 (4)). */
  const tip = (label: string, action: EditorAction, button: ReactElement) => (
    <TooltipTrigger>
      {button}
      <Tooltip>
        {label} <Keyboard>{capsText(action)}</Keyboard>
      </Tooltip>
    </TooltipTrigger>
  );

  const canDelete = selectedIds.some((id) => allElements(project).some((el) => el.id === id && el.type !== 'placeholder'));
  const tracks = displayTracks(project).map((d) => d.track);
  const markers = project.markers;
  const sceneLabel = (id: string): string | null => {
    const scene = sceneOf(project, id);
    return markers.find((m) => m.sceneId === scene && scene !== null)?.label ?? null;
  };
  const sceneMarkers = markers.filter((m) => m.sceneId !== null).sort((a, b) => a.time - b.time);
  const userMarkers = markers.filter((m) => m.sceneId === null).sort((a, b) => a.time - b.time);

  if (n === 0) return <Text className={styles.empty}>The timeline fills with the film&apos;s clips</Text>;

  return (
    <div className={styles.root} onContextMenu={onContextMenu}>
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
        {tip('Fit', 'zoom-fit', <IconButton icon={Maximize2} aria-label="Fit" onPress={() => applyZoom(fit)} />)}
        <MenuTrigger>
          <IconButton icon={Plus} aria-label="Add track" />
          <Menu onAction={(key) => store.getState().addTrack(key === 'audio' ? 'audio' : 'overlay')}>
            <MenuItem id="overlay">Overlay track</MenuItem>
            <MenuItem id="audio">Audio track</MenuItem>
          </Menu>
        </MenuTrigger>
        {tip('Snapping', 'toggle-snapping', (
          <ToggleButton aria-label="Snapping" variant="quiet" data-icon-only="" isSelected={snapping} onChange={(on) => store.getState().setSnapping(on)}>
            <Magnet size={ICON.size} strokeWidth={ICON.strokeWidth} aria-hidden />
          </ToggleButton>
        ))}
        {tip('Split at playhead', 'split', <IconButton icon={Scissors} aria-label="Split at playhead" onPress={() => store.getState().split('both')} />)}
        {tip('Delete', 'delete-selected', <IconButton icon={Trash2} aria-label="Delete" isDisabled={!canDelete} onPress={deleteAndRefocus} />)}
        {tip('Ripple', 'toggle-ripple', (
          <ToggleButton aria-label="Ripple" variant="quiet" data-icon-only="" isSelected={ripple} onChange={(on) => store.getState().setRipple(on)}>
            <ArrowLeftToLine size={ICON.size} strokeWidth={ICON.strokeWidth} aria-hidden />
          </ToggleButton>
        ))}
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
            <TimelineRuler zoom={zoom} fps={fps} duration={duration} markers={sceneMarkers} userMarkers={userMarkers} onSeekTo={seek} from={scrollLeft - OVERSCAN_PX} to={scrollLeft + laneViewport + OVERSCAN_PX} seek={seekController} width={laneWidth} />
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
              <TrackHeader track={t} removable={t !== project.tracks.main} onMute={() => store.getState().toggleTrackMute(t.id)} onHide={() => store.getState().toggleTrackHidden(t.id)} onRemove={() => { store.getState().removeTrack(t.id); scrollRef.current?.focus(); }} />
              <div data-track-row={index} data-muted={t.muted || undefined} data-hidden={t.hidden || undefined} className={`${styles.lane} ${styles.track}`} style={{ width: laneWidth }}>
                {t.elements.map((el) =>
                  el.type === 'placeholder' ? (
                    <Placeholder key={el.id} element={el} left={timeToX(el.startTime, zoom)} width={Math.max(1, timeToX(el.duration, zoom))} scene={sceneLabel(el.id)} selected={selectedIds.includes(el.id)} onSelect={select} />
                  ) : (
                  <TimelineClip key={el.id} element={el} projectId={projectId} left={timeToX(resizePreview?.id === el.id ? resizePreview.startTime : el.startTime, zoom)} width={Math.max(1, timeToX(resizePreview?.id === el.id ? resizePreview.duration : el.duration, zoom))} resize={resize} onNudgeEdge={onNudgeEdge(el.id)} scene={sceneLabel(el.id)} selected={selectedIds.includes(el.id)} onSelect={select} interaction={interaction} drag={preview !== null && preview.ids.includes(el.id) ? { x: preview.offsetX, y: preview.offsetY } : null} />
                  )
                )}
              </div>
            </div>
          ))}
          {preview !== null && preview.snapTime !== null ? <SnapLine time={preview.snapTime} zoom={zoom} offset={LABELS_COLUMN_WIDTH_PX} /> : null}
          {resizePreview !== null && resizePreview.snapTime !== null ? <SnapLine time={resizePreview.snapTime} zoom={zoom} offset={LABELS_COLUMN_WIDTH_PX} /> : null}
          <TimelinePlayhead time={currentTime} zoom={zoom} offset={LABELS_COLUMN_WIDTH_PX} />
        </div>
      </div>
      {menu === null ? null : <EditorContextMenu menu={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
