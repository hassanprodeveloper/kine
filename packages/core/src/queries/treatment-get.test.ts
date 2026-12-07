// treatment.get (V5-T02): registered, read-only; behaviour with the command in commands/treatment/treatment-commands.test.ts.
import { describe, expect, it } from 'vitest';
import { querySchemas } from '@kine/schema';
import { query } from './treatment-get';

describe('treatment.get', () => {
  it('is registered with schemas on the project stream and throws with no film open', () => {
    expect(query.type).toBe('treatment.get');
    expect(query.stream).toBe('project');
    expect(querySchemas['treatment.get']).toBeDefined();
    expect(() => query.handle({ client: { id: 'c', permissions: [] }, now: 1, engine: { get: () => ({ current: () => undefined }) } } as never, {})).toThrow();
  });
});
