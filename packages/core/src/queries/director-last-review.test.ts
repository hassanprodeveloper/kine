// director.lastReview (V12-T05): registered, read-only, schema-bound; behaviour is covered with the command in commands/director/review.test.ts.
import { describe, expect, it } from 'vitest';
import { querySchemas } from '@kine/schema';
import { query } from './director-last-review';

describe('director.lastReview', () => {
  it('is registered with schemas on the project stream', () => {
    expect(query.type).toBe('director.lastReview');
    expect(query.stream).toBe('project');
    expect(querySchemas['director.lastReview']).toBeDefined();
  });
  it('throws with no film open', () => {
    expect(() => query.handle({ client: { id: 'c', permissions: [] }, now: 1, engine: { get: () => ({ current: () => undefined }) } } as never, {})).toThrow();
  });
});
