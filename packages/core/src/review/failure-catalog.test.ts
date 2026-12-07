// RV-08: failure catalog data file.
import { describe, expect, it } from 'vitest';
import { ISSUE_CATEGORIES, LADDER_RUNGS, QC_CHECKS } from '@kine/schema';
import { FAILURE_CATALOG, defaultRungFor, labelFor } from './failure-catalog';

describe('failure catalog', () => {
  it('has exactly one entry per category and QC check, no other key', () => {
    const keys = FAILURE_CATALOG.entries.map((e) => e.key).sort();
    expect(keys).toEqual([...ISSUE_CATEGORIES, ...QC_CHECKS].sort());
    expect(new Set(keys).size).toBe(keys.length);
    for (const e of FAILURE_CATALOG.entries) {
      expect(e.source).toBe((QC_CHECKS as readonly string[]).includes(e.key) ? 'qc' : 'review');
      expect(LADDER_RUNGS).toContain(e.defaultRung);
      expect(e.label.length).toBeGreaterThan(0);
    }
  });
  it('maps rungs', () => {
    expect(defaultRungFor('character_inconsistency')).toBe('reference_swap');
    expect(defaultRungFor('visual_artifact')).toBe('model_change');
    expect(defaultRungFor('black_frames')).toBe('prompt_edit');
    expect(defaultRungFor('nope')).toBe('prompt_edit');
    expect(labelFor('black_frames')).toBe('Black frames');
    expect(labelFor('nope')).toBe('nope');
  });
});
