// continuityBlock text (V8-T04, CT-07).
import { describe, expect, it } from 'vitest';
import { continuityBlock } from './continuity';

describe('continuityBlock', () => {
  it('writes the four lines, props joined by comma', () => {
    expect(continuityBlock({ pose: 'p', position: 'q', light: 'l', props: ['a', 'b'] })).toBe('Continuity from the previous shot:\nPose: p\nPosition: q\nLight: l\nProps: a, b');
  });
  it('omits an empty props line and is deterministic', () => {
    const e = { pose: 'p', position: 'q', light: 'l', props: [] };
    expect(continuityBlock(e)).toBe(continuityBlock(e));
    expect(continuityBlock(e)).not.toContain('Props');
  });
});
