// sheet.writePrompt step input (S12-T08, DL-85): the description typed in the dialog reaches the prompt step.
import { describe, expect, it } from 'vitest';
import type { SqliteDb } from '../../db/sqlite';
import { buildWritePromptInput } from './write-prompt';

const row = { id: 's1', node_id: 'n1', name: 'Lantern', kind: 'prop', look_name: 'Variant 1', description: '', fields_json: '{"material":{"value":"brass","source":"user","missing":false}}' };
const sqlite = { prepare: (sql: string) => ({ get: () => (sql.includes('FROM look l JOIN subject') ? row : undefined), all: () => [] }) } as unknown as SqliteDb;

describe('buildWritePromptInput', () => {
  it('uses the typed description in the step input', () => {
    const input = buildWritePromptInput(sqlite, { lookId: 'L', referenceAssetIds: [], skillIds: [], description: 'Rusted brass, cracked glass' }, () => null, 1);
    expect(input.description).toBe('Rusted brass, cracked glass');
  });
  it('the design card comes from fields_json through designCardText (V4-T01)', () => {
    const input = buildWritePromptInput(sqlite, { lookId: 'L', referenceAssetIds: [], skillIds: [] }, () => null, 1);
    expect(input.designCard).toBe('material brass.');
    expect(buildWritePromptInput(sqlite, { lookId: 'L', referenceAssetIds: [], skillIds: [], description: 'Old' }, () => null, 1).designCard).toBe('Old; material brass.');
  });
  it('style is null with no style, and carries block + lock line per policy (V4-T02)', () => {
    expect(buildWritePromptInput(sqlite, { lookId: 'L', referenceAssetIds: [], skillIds: [] }, () => null, 1).style).toBeNull();
    const lock = JSON.stringify({ version: 1, imageAssetId: 'a', axes: { lens: '35mm', light: '', palette: '', filmLook: '', texture: '', pace: '' }, lockedAt: 1 });
    const mk = (policy: string): SqliteDb =>
      ({
        prepare: (sql: string) => ({
          get: () =>
            sql.includes('FROM look l JOIN subject') ? row : sql.includes('style_policy_json') ? { p: policy } : sql.includes('style_json') ? { style_json: '{"palette":"teal"}', style_lock_json: lock } : undefined,
          all: () => [],
        }),
      }) as unknown as SqliteDb;
    const p = { lookId: 'L', referenceAssetIds: [], skillIds: [] };
    expect(buildWritePromptInput(mk('{"inAssetImages":true,"inVideoPrompts":true}'), p, () => null, 1).style).toBe('Style: palette teal. Style lock: lens 35mm.');
    expect(buildWritePromptInput(mk('{"inAssetImages":false,"inVideoPrompts":true}'), p, () => null, 1).style).toBeNull();
  });
  it('falls back to the stored description', () => {
    const input = buildWritePromptInput(sqlite, { lookId: 'L', referenceAssetIds: [], skillIds: [] }, () => null, 1);
    expect(input.description).toBe('');
  });
  it('a variant look\'s variant_kind reaches the design card as the Variant line (A-O21, DL-115)', () => {
    const db = { prepare: (sql: string) => ({ get: () => (sql.includes('FROM look l JOIN subject') ? { ...row, variant_kind: 'outfit' } : undefined), all: () => [] }) } as unknown as SqliteDb;
    expect(buildWritePromptInput(db, { lookId: 'L', referenceAssetIds: [], skillIds: [] }, () => null, 1).designCard).toBe('Variant: outfit — Variant 1\nmaterial brass.');
    expect(buildWritePromptInput(sqlite, { lookId: 'L', referenceAssetIds: [], skillIds: [] }, () => null, 1).designCard).toBe('material brass.');
  });
});
