// V13-T03 (PL-73): every Home studio call carries the library stream, asked once from the app-stream `studio.library`.
import type { KineClient } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { studioCalls, studioStream } from './useStudio';

const LIB = '01HLIBRARY00000000000000000';

function fake() {
  const seen: Array<{ kind: string; type: string; stream: string | undefined }> = [];
  const client = {
    query: (type: string, _p: unknown, stream?: string) => {
      seen.push({ kind: 'query', type, stream });
      return Promise.resolve(type === 'studio.library' ? { projectId: LIB } : { items: [], nextCursor: null, total: 0 });
    },
    command: (type: string, _p: unknown, stream?: string) => {
      seen.push({ kind: 'command', type, stream });
      return Promise.resolve(null);
    },
  } as unknown as KineClient;
  return { client, seen };
}

describe('studio stream routing', () => {
  it('sends history, favorite, attach and generate on project:<libraryId>; asks the library once', async () => {
    const { client, seen } = fake();
    const c = studioCalls(client);
    await c.history({ type: 'all', favorites: false }, 60);
    await c.favorite('t1', true);
    await c.attach();
    await c.generate({ modality: 'image', modelId: 'm', prompt: 'p', options: {}, references: [], refine: false });
    const lib = seen.filter((s) => s.type === 'studio.library');
    expect(lib).toEqual([{ kind: 'query', type: 'studio.library', stream: undefined }]);
    const rest = seen.filter((s) => s.type !== 'studio.library');
    expect(rest.map((s) => s.type)).toEqual(['studio.history', 'studio.favorite', 'studio.attach', 'studio.generate']);
    for (const s of rest) expect(s.stream).toBe(`project:${LIB}`);
  });

  it('studioStream resolves the stream the report-issue panel uses', async () => {
    const { client } = fake();
    expect(await studioStream(client)).toBe(`project:${LIB}`);
  });
});
