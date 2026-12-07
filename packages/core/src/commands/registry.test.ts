// V17-T02 (B-L6): buildCommandRegistry rejects a command file without a valid `meta`.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildCommandRegistry } from './registry';

const command = { type: 'x.y', payload: z.object({}), result: z.object({}), stream: 'app' as const, handle: () => ({}) };
const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' };

describe('buildCommandRegistry meta enforcement', () => {
  it('throws naming the file when meta is missing', () => {
    expect(() => buildCommandRegistry({ './x/y.ts': { command } })).toThrow(/\.\/x\/y\.ts/);
  });
  it('throws naming the file when meta is invalid', () => {
    expect(() => buildCommandRegistry({ './x/y.ts': { command, meta: { riskClass: 'nope' } } })).toThrow(/\.\/x\/y\.ts/);
  });
  it('registers a valid file and skips a file without a command', () => {
    const reg = buildCommandRegistry({ './x/y.ts': { command, meta }, './x/helper.ts': {} });
    expect([...reg.keys()]).toEqual(['x.y']);
  });
});
