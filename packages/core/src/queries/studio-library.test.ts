import { describe, expect, it } from 'vitest';
import { query } from './studio-library';

describe('studio.library', () => {
  it('is an app-stream query answering the library id', () => {
    expect(query.stream).toBe('app');
    const ctx = { engine: { get: (k: string) => (k === 'studioLibraryId' ? '01HZZZZZZZZZZZZZZZZZZZZZZZ' : undefined) } };
    expect(query.handle(ctx as never, {})).toEqual({ projectId: '01HZZZZZZZZZZZZZZZZZZZZZZZ' });
  });
});
