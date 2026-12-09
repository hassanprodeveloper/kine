import { TICKS_PER_SECOND } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { BASE_PX_PER_SECOND, ZOOM_BUTTON_FACTOR, ZOOM_MAX, ZOOM_MIN, clampZoom, fitZoom, pxPerSecond, rulerConfig, sliderToZoom, timeToX, xToTime, zoomIn, zoomOut, zoomToSlider } from './geometry';

describe('geometry: zoom and time to pixels', () => {
  it('uses the upstream constants', () => {
    expect([BASE_PX_PER_SECOND, ZOOM_MIN, ZOOM_MAX, ZOOM_BUTTON_FACTOR]).toEqual([50, 0.1, 100, 1.7]);
  });
  it('maps ticks to px and back, snapped to the frame', () => {
    expect(pxPerSecond(2)).toBe(100);
    expect(timeToX(TICKS_PER_SECOND, 2)).toBe(100);
    expect(xToTime(100, 2, 24)).toBe(TICKS_PER_SECOND);
    expect(xToTime(101, 2, 24)).toBe(TICKS_PER_SECOND); // 1.01 s is frame 24.24
    expect(xToTime(-30, 2, 24)).toBe(0);
    expect(xToTime(1e6, 2, 24, 3 * TICKS_PER_SECOND)).toBe(3 * TICKS_PER_SECOND);
  });
  it('clamps zoom and steps by the button factor', () => {
    expect(clampZoom(1000)).toBe(ZOOM_MAX);
    expect(clampZoom(0.001)).toBe(ZOOM_MIN);
    expect(clampZoom(0.001, 0.5)).toBe(0.5);
    expect(zoomIn(1, 0.1)).toBeCloseTo(1.7);
    expect(zoomOut(1, 0.1)).toBeCloseTo(1 / 1.7);
    expect(zoomOut(0.2, 0.19)).toBe(0.19);
  });
  it('round-trips the slider position', () => {
    for (const z of [0.5, 1, 7, 100]) expect(sliderToZoom(zoomToSlider(z, 0.5), 0.5)).toBeCloseTo(z, 6);
    expect(zoomToSlider(0.5, 0.5)).toBe(0);
    expect(zoomToSlider(ZOOM_MAX, 0.5)).toBe(1);
  });
});

describe('geometry: fitZoom', () => {
  it('fits the duration into the width', () => {
    expect(fitZoom(10 * TICKS_PER_SECOND, 500)).toBeCloseTo(1);
    expect(fitZoom(6 * TICKS_PER_SECOND, 900)).toBeCloseTo(3);
  });
  it('stays inside the zoom range and survives an empty film or width', () => {
    expect(fitZoom(0, 900)).toBeLessThanOrEqual(ZOOM_MAX);
    expect(fitZoom(TICKS_PER_SECOND, 1e9)).toBe(ZOOM_MAX);
    expect(fitZoom(1e3 * TICKS_PER_SECOND, 10)).toBe(ZOOM_MIN);
    expect(fitZoom(TICKS_PER_SECOND, 0)).toBe(ZOOM_MIN);
  });
});

describe('geometry: ruler spacing', () => {
  it.each([24, 25, 30] as const)('labels are at least 120 px apart, ticks 18 px, and every label lands on a tick (%i fps)', (fps) => {
    for (let zoom = ZOOM_MIN; zoom <= ZOOM_MAX; zoom *= 1.3) {
      const c = rulerConfig(zoom, fps);
      expect(c.labelIntervalSeconds * pxPerSecond(zoom)).toBeGreaterThanOrEqual(120 - 1e-6);
      expect(c.tickIntervalSeconds * pxPerSecond(zoom)).toBeGreaterThanOrEqual(18 - 1e-6);
      const ratio = c.labelIntervalSeconds / c.tickIntervalSeconds;
      expect(Math.abs(ratio - Math.round(ratio))).toBeLessThan(1e-9);
    }
  });
  it('shows frame labels when zoomed in and whole seconds when zoomed out', () => {
    expect(rulerConfig(ZOOM_MAX, 24).labelIntervalSeconds).toBeLessThan(1);
    expect(rulerConfig(1, 24).labelIntervalSeconds).toBeGreaterThanOrEqual(1);
  });
});
