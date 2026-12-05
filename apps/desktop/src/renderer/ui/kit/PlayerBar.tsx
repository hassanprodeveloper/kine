'use client';
import {useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject} from 'react';
import {ChevronLeft, ChevronRight, Maximize, Pause, Play, Volume2, VolumeX} from 'lucide-react';
import {IconButton} from './IconButton';
import {Slider} from './Slider';
import './PlayerBar.css';

export interface PlayerBarProps {
  /** The video the bar drives. The video holds the playback state; the bar reads it from events. */
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Frames per second, used for one-frame steps. */
  fps?: number;
  className?: string;
}

const MAX_RATE = 4;
const REWIND_SECONDS = 1;

export function formatTime(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

interface Snapshot {
  paused: boolean;
  time: number;
  duration: number;
  muted: boolean;
}

function read(v: HTMLVideoElement | null): Snapshot {
  return {
    paused: v ? v.paused : true,
    time: v ? v.currentTime : 0,
    duration: v && Number.isFinite(v.duration) ? v.duration : 0,
    muted: v ? v.muted || v.volume === 0 : false,
  };
}

export function PlayerBar({videoRef, fps = 24, className}: PlayerBarProps) {
  const [state, setState] = useState<Snapshot>(() => read(videoRef.current));
  const barRef = useRef<HTMLDivElement>(null);

  // Mirror the video's own state; the bar owns none of it.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const sync = () => setState(read(v));
    sync();
    const events = ['play', 'pause', 'timeupdate', 'durationchange', 'volumechange', 'seeked', 'loadedmetadata'];
    for (const e of events) v.addEventListener(e, sync);
    return () => {
      for (const e of events) v.removeEventListener(e, sync);
    };
  }, [videoRef]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play();
    } else {
      v.pause();
    }
  }, [videoRef]);

  const step = useCallback(
    (frames: number) => {
      const v = videoRef.current;
      if (!v || !v.paused) return;
      const max = Number.isFinite(v.duration) ? v.duration : Infinity;
      v.currentTime = Math.min(max, Math.max(0, v.currentTime + frames / fps));
    },
    [videoRef, fps],
  );

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (v) v.muted = !v.muted;
  }, [videoRef]);

  const fullscreen = useCallback(() => {
    const v = videoRef.current;
    const target = v?.parentElement ?? v;
    if (!target) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void target.requestFullscreen?.();
  }, [videoRef]);

  // F7 keys. `fromSlider` / `fromButton` leave the native key to the focused control.
  const handleKey = useCallback(
    (e: KeyboardEvent | ReactKeyboardEvent) => {
      const v = videoRef.current;
      if (!v || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const onButton = target?.closest('button') != null;
      const onSlider = target?.closest('[role="slider"]') != null;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      let handled = true;
      switch (key) {
        case ' ':
          if (onButton) return;
          togglePlay();
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
          if (onSlider || !v.paused) return;
          step(key === 'ArrowLeft' ? -1 : 1);
          break;
        case 'j':
          v.playbackRate = 1;
          v.currentTime = Math.max(0, v.currentTime - REWIND_SECONDS);
          break;
        case 'k':
          v.playbackRate = 1;
          v.pause();
          break;
        case 'l':
          if (v.paused) {
            v.playbackRate = 1;
            void v.play();
          } else {
            v.playbackRate = Math.min(MAX_RATE, v.playbackRate * 2);
          }
          break;
        case 'm':
          toggleMute();
          break;
        case 'f':
          fullscreen();
          break;
        default:
          handled = false;
      }
      if (handled) e.preventDefault();
    },
    [videoRef, togglePlay, step, toggleMute, fullscreen],
  );

  // Keys on the video itself (listener on the element, never on window/document).
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onKey = (e: KeyboardEvent) => handleKey(e);
    v.addEventListener('keydown', onKey);
    return () => v.removeEventListener('keydown', onKey);
  }, [videoRef, handleKey]);

  const seek = (t: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = t;
  };

  return (
    <div
      ref={barRef}
      role="group"
      aria-label="Player"
      className={['kine-player-bar', className].filter(Boolean).join(' ')}
      onKeyDown={handleKey}
    >
      <IconButton icon={state.paused ? Play : Pause} aria-label={state.paused ? 'Play' : 'Pause'} onPress={togglePlay} />
      <IconButton icon={ChevronLeft} aria-label="Back one frame" onPress={() => step(-1)} />
      <IconButton icon={ChevronRight} aria-label="Forward one frame" onPress={() => step(1)} />
      <Slider
        aria-label="Seek"
        className={({defaultClassName}) => `${defaultClassName ?? ''} kine-player-bar__seek`}
        value={Math.min(state.time, state.duration)}
        minValue={0}
        maxValue={state.duration}
        step={0.01}
        isDisabled={state.duration <= 0}
        onChange={seek}
      />
      <span className="kine-player-bar__time caption">
        {formatTime(state.time)} / {formatTime(state.duration)}
      </span>
      <IconButton
        icon={state.muted ? VolumeX : Volume2}
        aria-label={state.muted ? 'Unmute' : 'Mute'}
        onPress={toggleMute}
      />
      <IconButton icon={Maximize} aria-label="Fullscreen" onPress={fullscreen} />
    </div>
  );
}
