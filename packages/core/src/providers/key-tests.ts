// Key-test discovery (S6 rule 1): every `providers/<id>/key-test.ts` that exports `keyTest` is a provider
// Kine can verify a key for. Nothing lists them by hand (as `commands/registry.ts` does for commands).
// A provider with no sourced key-test endpoint has no file and is not listed.
import type { EngineContext } from '../modules';
import type { TestKeyResult } from './byteplus/client';

/** What a key test can say. `no_key` only occurs when testing the saved key and none is stored. */
export type KeyTestOutcome = TestKeyResult;

/** `candidateKey` given: test that key in memory without caching or saving it. Omitted: test the saved key. */
export type KeyTest = (engine: EngineContext, candidateKey?: string) => Promise<KeyTestOutcome>;

/** Optional: runs after the vault saved a tested key, so the provider's client drops any cached key. */
export type AfterSave = (engine: EngineContext) => void;

type KeyTestFile = { keyTest?: KeyTest; afterSave?: AfterSave };

const KEY_TEST_PATH = /^\.\/([^/]+)\/key-test\.ts$/;

export function buildKeyTests(files: Record<string, KeyTestFile>): Map<string, KeyTest> {
  const out = new Map<string, KeyTest>();
  for (const [file, mod] of Object.entries(files)) {
    const id = KEY_TEST_PATH.exec(file)?.[1];
    if (id === undefined || mod.keyTest === undefined) continue;
    out.set(id, mod.keyTest);
  }
  return out;
}

export function buildAfterSaves(files: Record<string, KeyTestFile>): Map<string, AfterSave> {
  const out = new Map<string, AfterSave>();
  for (const [file, mod] of Object.entries(files)) {
    const id = KEY_TEST_PATH.exec(file)?.[1];
    if (id !== undefined && mod.afterSave !== undefined) out.set(id, mod.afterSave);
  }
  return out;
}

let discoveredAfterSaves: Map<string, AfterSave> | undefined;

export function discoverAfterSaves(): Map<string, AfterSave> {
  discoveredAfterSaves ??= buildAfterSaves(import.meta.glob<KeyTestFile>(['./*/key-test.ts'], { eager: true }));
  return discoveredAfterSaves;
}

let discovered: Map<string, KeyTest> | undefined;

export function discoverKeyTests(): Map<string, KeyTest> {
  discovered ??= buildKeyTests(import.meta.glob<KeyTestFile>(['./*/key-test.ts'], { eager: true }));
  return discovered;
}
