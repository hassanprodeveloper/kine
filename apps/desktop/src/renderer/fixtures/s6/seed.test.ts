import { AppSnapshotResultSchema, BackendStatusSchema, StorageFreeSpaceResultSchema } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { isS6Name, S6_FIXTURES } from './index';
import { S6_SEEDS, s6FixtureNames } from './seed';
import { setupOpeningFor } from './S6LiveFixture';

describe('S6 live seeds', () => {
  it('covers the nine variant-A reference screens', () => {
    expect(s6FixtureNames()).toEqual([
      'providers-add-dialog',
      'providers-empty',
      'providers-list',
      'setup-a1-welcome',
      'setup-a2-claude-code',
      'setup-a3-providers',
      'setup-a4-storage',
      'setup-a5-ready',
      'skills-list-editor',
    ]);
  });

  for (const [name, seed] of Object.entries(S6_SEEDS)) {
    it(`${name}: parses with the app-snapshot, llm.detect and storage.freeSpace schemas`, () => {
      expect(() => AppSnapshotResultSchema.parse(seed.app)).not.toThrow();
      expect(() => BackendStatusSchema.parse(seed.llmDetect)).not.toThrow();
      expect(() => StorageFreeSpaceResultSchema.parse(seed.freeSpace)).not.toThrow();
      expect(isS6Name(name)).toBe(true);
    });
  }

  it('uses the references placeholders (412 GB free, /usr/local/bin/claude)', () => {
    const seed = S6_SEEDS['setup-a4-storage']!;
    expect(seed.freeSpace.freeBytes).toBe(412 * 1_000_000_000);
    expect(seed.llmDetect.path).toBe('/usr/local/bin/claude');
  });

  it('opens the setup at the references step, and only for setup screens', () => {
    expect(setupOpeningFor('setup-a1-welcome')?.initialStep).toBe('welcome');
    expect(setupOpeningFor('setup-a2-claude-code')?.initialStep).toBe('cli');
    expect(setupOpeningFor('setup-a3-providers')?.initialStep).toBe('providers');
    expect(setupOpeningFor('setup-a4-storage')?.initialStep).toBe('storage');
    expect(setupOpeningFor('setup-a5-ready')?.initialStep).toBe('done');
    expect(setupOpeningFor('providers-list')).toBeNull();
  });

  it('routes only setup, providers and skills names to S6', () => {
    expect(isS6Name('home-a-history')).toBe(false);
    expect(isS6Name('canvas-app-view')).toBe(false);
    expect(Object.keys(S6_FIXTURES).every(isS6Name)).toBe(true);
  });

  it('providers-empty: no saved key, yet the status-bar rows and running count the reference draws (A-62)', () => {
    const seed = S6_SEEDS['providers-empty']!;
    expect(seed.app.providers).toEqual([]);
    expect(seed.providers.map((r) => r.name)).toEqual(['BytePlus', 'Kling', 'MiniMax', 'Higgsfield']);
    expect(seed.providers.find((r) => r.name === 'Kling')?.state).toBe('paused');
    expect(seed.running).toBe(2);
  });

  it('providers-add-dialog: the empty page, with two providers still without a key for the dialog', () => {
    const seed = S6_SEEDS['providers-add-dialog']!;
    expect(seed.app.providers).toEqual([]);
    expect(seed.providers.filter((r) => r.state === 'not_connected').map((r) => r.name)).toEqual(['MiniMax', 'Higgsfield']);
  });
});
