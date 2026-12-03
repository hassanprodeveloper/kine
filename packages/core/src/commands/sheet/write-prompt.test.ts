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
  it('falls back to the stored description', () => {
    const input = buildWritePromptInput(sqlite, { lookId: 'L', referenceAssetIds: [], skillIds: [] }, () => null, 1);
    expect(input.description).toBe('');
  });
});
