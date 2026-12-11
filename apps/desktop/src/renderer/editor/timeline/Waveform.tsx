// Waveform of an audio clip (E5-T03b, A-E5-5): one canvas filling the clip body, 2 px bars with 1 px gaps, centred, height by peak.
// The summary comes from the session cache (stored once, never decoded again on a reopen); drawing redraws on zoom, trim, resize and theme only.
import type { EditorElement, EditorWaveform } from '@kine/schema';
import { useEffect, useRef, useState } from 'react';
import { getKine } from '../../kine';
import { createWaveformCache, type WaveformCache } from '../audio/waveform-cache';
import { bucketsForClip } from '../audio/waveform';
import { openMediabunny } from '../playback/decoder';
import { videoUrl } from '../media/url';
import styles from './Timeline.module.css';
import { TIMELINE_TRACK_THEME } from './theme';

export type WaveformState = 'loading' | 'ready' | 'none';

const BAR_PX = 2;
const GAP_PX = 1;

/** One cache per open film in this renderer session. */
const caches = new Map<string, WaveformCache>();
function cacheFor(projectId: string): WaveformCache {
  let cache = caches.get(projectId);
  if (cache === undefined) {
    cache = createWaveformCache(getKine(), projectId, (assetId) => openMediabunny(videoUrl(projectId, assetId)));
    caches.set(projectId, cache);
  }
  return cache;
}

export interface WaveformProps {
  element: Extract<EditorElement, { type: 'audio' }>;
  projectId: string;
  /** The clip's width in px. */
  width: number;
  onState(state: WaveformState): void;
}

export function Waveform({ element, projectId, width, onState }: WaveformProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [summary, setSummary] = useState<EditorWaveform | null>(null);
  const [theme, setTheme] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const { assetId, startTime, trimStart, duration } = element;
  const rate = element.retime?.rate;

  useEffect(() => {
    let live = true;
    onState('loading');
    void cacheFor(projectId).get(assetId).then((s) => {
      if (!live) return;
      setSummary(s);
      onState(s === null ? 'none' : 'ready');
    });
    return () => {
      live = false;
    };
  }, [projectId, assetId, onState]);

  useEffect(() => {
    const canvas = ref.current;
    if (canvas === null || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setSize({ w: canvas.clientWidth, h: canvas.clientHeight }));
    });
    ro.observe(canvas);
    const mo = new MutationObserver(() => setTheme((t) => t + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (canvas === null || !ctx || summary === null || size.w === 0 || size.h === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    ctx.fillStyle = getComputedStyle(canvas).color;
    const bars = Math.floor((size.w + GAP_PX) / (BAR_PX + GAP_PX));
    const peaks = bucketsForClip(summary, { startTime, trimStart, retime: rate === undefined ? undefined : { rate } }, 0, size.w, bars, duration / Math.max(1, width));
    peaks.forEach((peak, i) => {
      if (peak <= 0) return;
      const h = Math.max(1, Math.round(peak * size.h));
      ctx.fillRect(i * (BAR_PX + GAP_PX), Math.round((size.h - h) / 2), BAR_PX, h);
    });
  }, [summary, size, theme, startTime, trimStart, rate, duration, width]);

  return <canvas ref={ref} aria-hidden className={styles.waveform} style={{ color: TIMELINE_TRACK_THEME.audio.waveform }} />;
}
