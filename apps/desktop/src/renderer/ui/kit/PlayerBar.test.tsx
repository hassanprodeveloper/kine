// @vitest-environment jsdom
// U8-T01: PlayerBar transport and F7 keys, by role and name.
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {createRef} from 'react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {PlayerBar} from './PlayerBar';

afterEach(cleanup);

function setup(fps?: number) {
  const ref = createRef<HTMLVideoElement>();
  const utils = render(
    <div>
      <video ref={ref} tabIndex={0} aria-label="clip" />
      <PlayerBar videoRef={ref} fps={fps} />
      <button>outside</button>
    </div>,
  );
  const v = ref.current!;
  let paused = true;
  Object.defineProperty(v, 'paused', {get: () => paused, configurable: true});
  Object.defineProperty(v, 'duration', {value: 10, configurable: true});
  v.play = vi.fn(() => {
    paused = false;
    v.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  v.pause = vi.fn(() => {
    paused = true;
    v.dispatchEvent(new Event('pause'));
  });
  fireEvent(v, new Event('durationchange'));
  return {v, ...utils};
}

describe('PlayerBar', () => {
  it('toggles play/pause and flips the label', async () => {
    const user = userEvent.setup();
    const {v} = setup();
    await user.click(screen.getByRole('button', {name: 'Play'}));
    expect(v.play).toHaveBeenCalled();
    await user.click(screen.getByRole('button', {name: 'Pause'}));
    expect(v.pause).toHaveBeenCalled();
    expect(screen.getByRole('button', {name: 'Play'})).toBeTruthy();
  });

  it('Seek slider sets currentTime and the label reads m:ss / m:ss', async () => {
    const user = userEvent.setup();
    const {v} = setup();
    expect(screen.getByText('0:00 / 0:10')).toBeTruthy();
    const seek = screen.getByRole('slider', {name: 'Seek'});
    seek.focus();
    await user.keyboard('{ArrowRight}');
    expect(v.currentTime).toBeGreaterThan(0);
    expect(v.currentTime).toBeLessThanOrEqual(0.011);
  });

  it('steps one frame only when paused', async () => {
    const user = userEvent.setup();
    const {v} = setup(25);
    v.currentTime = 1;
    await user.click(screen.getByRole('button', {name: 'Forward one frame'}));
    expect(v.currentTime).toBeCloseTo(1.04);
    await user.click(screen.getByRole('button', {name: 'Back one frame'}));
    expect(v.currentTime).toBeCloseTo(1);
    v.focus();
    await user.keyboard('{ArrowRight}');
    expect(v.currentTime).toBeCloseTo(1.04);
    await user.keyboard('{ArrowLeft}');
    expect(v.currentTime).toBeCloseTo(1);
    await user.keyboard('l'); // playing
    await user.keyboard('{ArrowRight}');
    expect(v.currentTime).toBeCloseTo(1);
  });

  it('J/K/L, Space, M, F act while focus is on the bar or the video', async () => {
    const user = userEvent.setup();
    const {v} = setup();
    const full = vi.fn();
    (v.parentElement as HTMLElement).requestFullscreen = full as never;
    const play = screen.getByRole('button', {name: 'Play'});
    play.focus();
    await user.keyboard('l');
    expect(v.play).toHaveBeenCalledTimes(1);
    await user.keyboard('l');
    expect(v.playbackRate).toBe(2);
    await user.keyboard('k');
    expect(v.pause).toHaveBeenCalled();
    v.currentTime = 5;
    await user.keyboard('j');
    expect(v.currentTime).toBe(4);
    await user.keyboard('m');
    expect(v.muted).toBe(true);
    expect(screen.getByRole('button', {name: 'Unmute'})).toBeTruthy();
    await user.keyboard('f');
    expect(full).toHaveBeenCalled();
    v.focus();
    await user.keyboard(' ');
    expect(v.play).toHaveBeenCalledTimes(2);
  });

  it('ignores the keys while focus is outside', async () => {
    const user = userEvent.setup();
    const {v} = setup();
    screen.getByRole('button', {name: 'outside'}).focus();
    await user.keyboard('lkjmf ');
    expect(v.play).not.toHaveBeenCalled();
    expect(v.muted).toBe(false);
  });

  it('mute button toggles muted', async () => {
    const user = userEvent.setup();
    const {v} = setup();
    await user.click(screen.getByRole('button', {name: 'Mute'}));
    expect(v.muted).toBe(true);
    await user.click(screen.getByRole('button', {name: 'Unmute'}));
    expect(v.muted).toBe(false);
  });

  it('adds no keydown listener on window or document', () => {
    const w = vi.spyOn(window, 'addEventListener');
    const d = vi.spyOn(document, 'addEventListener');
    setup();
    const keyCalls = [...w.mock.calls, ...d.mock.calls].filter(([t]) => t === 'keydown');
    expect(keyCalls.length).toBe(0);
    w.mockRestore();
    d.mockRestore();
  });
});
