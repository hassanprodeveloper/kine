// sheet.writePrompt step input (S12-T08, DL-85): the description typed in the dialog reaches the prompt step.
import { describe, expect, it } from 'vitest';
import type { SqliteDb } from '../../db/sqlite';
import { buildWritePromptInput } from './write-prompt';

const row = { id: 's1', node_id: 'n1', name: 'Lantern', kind: 'prop', look_name: 'Variant 1', description: '' };
const sqlite = { prepare: (sql: string) => ({ get: () => (sql.includes('FROM look l JOIN subject') ? row : undefined), all: () => [] }) } as unknown as SqliteDb;

describe('buildWritePromptInput', () => {
  it('uses the typed description in the step input', () => {
    const input = buildWritePromptInput(sqlite, { lookId: 'L', referenceAssetIds: [], skillIds: [], description: 'Rusted brass, cracked glass' }, () => null, 1);
    expect(input.description).toBe('Rusted brass, cracked glass');
  });
  it('falls back to the stored description', () => {
    const input = buildWritePromptInput(sqlite, { lookId: 'L', referenceAssetIds: [], skillIds: [] }, () => null, 1);
    expect(input.description).toBe('');
  });
});
