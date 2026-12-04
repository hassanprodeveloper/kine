import { describe, expect, it } from 'vitest';
import { wantsDraft } from './draft';

describe('wantsDraft', () => {
  it('defaults to draft first', () => expect(wantsDraft({})).toBe(true));
  it('follows the project default', () => {
    expect(wantsDraft({ draftDefault: false })).toBe(false);
    expect(wantsDraft({ draftDefault: true })).toBe(true);
  });
  it('the override wins either way', () => {
    expect(wantsDraft({ draftDefault: false }, true)).toBe(true);
    expect(wantsDraft({ draftDefault: true }, false)).toBe(false);
  });
});
