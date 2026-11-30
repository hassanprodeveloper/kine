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
    expect(answerS6Query(seed, 'provider.list')).toEqual({ providers: seed.providers });
    expect(answerS6Query(seed, 'skill.list')).toBe(seed.skills);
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
