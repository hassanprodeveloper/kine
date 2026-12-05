import { createKineClient } from '@kine/schema/client';
import { describe, expect, it } from 'vitest';
import { S6_SEEDS } from './seed';
import { answerS6Query, createS6StubPort } from './stub';

const seed = S6_SEEDS['providers-list']!;

describe('S6 stub port', () => {
  it('answers seeded queries from the seed', async () => {
    const client = createKineClient(createS6StubPort(seed));
    await expect(client.query('storage.freeSpace', {})).resolves.toEqual(seed.freeSpace);
    await expect(client.query('app.snapshot', {})).resolves.toMatchObject({ providers: [{ provider: 'byteplus', last4: 'a91f' }] });
  });

  it('answers an unseeded type with undefined, as answerQuery does', () => {
    expect(answerS6Query(seed, 'project.snapshot')).toBeUndefined();
    // A keyed row's `testedAt` is "now" when asked (the detail reads "Just now"); everything else is the seed's.
    const now = Date.now();
    const got = (answerS6Query(seed, 'provider.list') as { providers: { testedAt: number | null }[] }).providers;
    expect(got.map((r) => ({ ...r, testedAt: r.testedAt === null ? null : 0 }))).toEqual(seed.providers.map((r) => ({ ...r, testedAt: r.testedAt === null ? null : 0 })));
    for (const r of got) if (r.testedAt !== null) expect(r.testedAt).toBeGreaterThanOrEqual(now);
    expect(answerS6Query(seed, 'skill.list')).toBe(seed.skills);
  });

  it('answers projects.list with no projects', async () => {
    const client = createKineClient(createS6StubPort(seed));
    await expect(client.query('projects.list', {})).resolves.toEqual({ projects: [] });
  });

  it('rejects an unseeded query through the base stub', async () => {
    const client = createKineClient(createS6StubPort(seed));
    await expect(client.query('project.snapshot', { projectId: 'x' } as never)).rejects.toThrow(/no seed/);
  });

  it('records commands, answers llm.detect from the seed and acknowledges others with null', async () => {
    const port = createS6StubPort(seed);
    const client = createKineClient(port);
    await expect(client.command('llm.detect', {} as never)).resolves.toMatchObject({ path: '/usr/local/bin/claude' });
    await client.command('onboarding.complete', {} as never);
    expect(port.commands.map((c) => c.type)).toEqual(['llm.detect', 'onboarding.complete']);
  });
});
