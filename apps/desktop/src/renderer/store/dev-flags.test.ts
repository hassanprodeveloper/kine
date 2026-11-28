import { describe, expect, it } from 'vitest';
import { devFlagOn } from './dev-flags';

const state = (flags: Record<string, boolean> | undefined) =>
  ({ app: { settings: flags === undefined ? null : { 'dev.flags': flags } } }) as never;

describe('devFlagOn', () => {
  it('is false without settings, without the flag, or when the flag is false', () => {
    expect(devFlagOn(state(undefined), 'characters')).toBe(false);
    expect(devFlagOn(state({}), 'characters')).toBe(false);
    expect(devFlagOn(state({ characters: false }), 'characters')).toBe(false);
  });
  it('is true only when the flag is true', () => {
    expect(devFlagOn(state({ characters: true }), 'characters')).toBe(true);
    expect(devFlagOn(state({ characters: true }), 'other')).toBe(false);
  });
});
