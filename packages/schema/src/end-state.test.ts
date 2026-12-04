import { describe, expect, it } from 'vitest';
import { TakeEndStateInputSchema, TakeEndStateSchema, parseEndStateJson } from './end-state';

const ok = { pose: 'standing', position: 'by the door', light: 'warm lamp', props: ['cup'] };

describe('end state', () => {
  it('accepts pose, position, light, props', () => {
    expect(TakeEndStateInputSchema.safeParse(ok).success).toBe(true);
    expect(TakeEndStateSchema.parse({ ...ok, source: 'user' }).source).toBe('user');
  });
  it('refuses an empty pose, a 201-char light and 11 props', () => {
    expect(TakeEndStateInputSchema.safeParse({ ...ok, pose: '' }).success).toBe(false);
    expect(TakeEndStateInputSchema.safeParse({ ...ok, light: 'x'.repeat(201) }).success).toBe(false);
    expect(TakeEndStateInputSchema.safeParse({ ...ok, props: Array.from({ length: 11 }, () => 'p') }).success).toBe(false);
    expect(TakeEndStateInputSchema.safeParse({ ...ok, props: ['x'.repeat(121)] }).success).toBe(false);
  });
  it('parseEndStateJson returns null for null or unreadable text', () => {
    expect(parseEndStateJson(null)).toBeNull();
    expect(parseEndStateJson('{bad')).toBeNull();
    expect(parseEndStateJson(JSON.stringify({ ...ok, source: 'claude' }))?.source).toBe('claude');
  });
});
