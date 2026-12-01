// DL-67: every step schema is draft-07 and stays inside the keyword subset the claude CLI / Anthropic API accept.
import { describe, expect, it } from 'vitest';
import { buildArgs } from '../backends/claude-cli/args';
import { outputJsonSchema } from './define';
import { discoverSteps } from './registry';

// Rejected by the Anthropic API (DL-67). `minLength`/`minimum`/`maximum` are API-unsupported too, but the claude CLI 2.1.332
// accepted every step schema that uses them (run 2026-12-01), so they are allowed here until a CLI run says otherwise.
const FORBIDDEN = ['oneOf', 'not', 'multipleOf'];

function keys(node: unknown, found: Set<string>): void {
  if (Array.isArray(node)) return node.forEach((n) => keys(n, found));
  if (node === null || typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node)) {
    found.add(k);
    // `properties` maps user field names to schemas: recurse into the values, not the names.
    if (k === 'properties' && v !== null && typeof v === 'object') Object.values(v).forEach((p) => keys(p, found));
    else keys(v, found);
  }
}

describe('step output schemas (DL-67)', () => {
  const steps = discoverSteps().list();
  it('discovers steps', () => expect(steps.length).toBeGreaterThan(0));
  for (const step of steps) {
    it(`${step.id}: draft-07, no root $schema sent to the CLI, no unsupported keyword`, () => {
      const schema = outputJsonSchema(step);
      expect(schema.$schema).toBe('http://json-schema.org/draft-07/schema#');
      const found = new Set<string>();
      keys(schema, found);
      expect(FORBIDDEN.filter((k) => found.has(k))).toEqual([]);
      const req = { outputSchema: schema, attachments: [], sessionId: 's' } as never;
      const a = buildArgs({ req, settings: { model: '', effort: '', inheritUserConfig: false }, systemFile: '/t/s.md' });
      expect(JSON.parse(a[a.indexOf('--json-schema') + 1]!)).not.toHaveProperty('$schema');
    });
  }
});
