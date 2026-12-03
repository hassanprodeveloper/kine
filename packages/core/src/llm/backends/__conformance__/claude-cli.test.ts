import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeProcessRunner } from '../../../host/node-process';
import { createClaudeCliBackend } from '../claude-cli';
import { runBackendConformance } from './suite';

const FAKE = fileURLToPath(new URL('../../../../../../tooling/fake-claude/claude', import.meta.url));

// The real claude-cli backend against the fake `claude` executable (14 §5): scenarios are chosen by env.
runBackendConformance('claude-cli', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kine-conf-cli-'));
  const env: Record<string, string | undefined> = { ...process.env, KINE_FAKE_CLAUDE_STATE: join(dir, 'state') };
  const backend = createClaudeCliBackend({
    runner: new NodeProcessRunner({ killGraceMs: 200 }),
    getOverridePath: () => FAKE,
    tempDir: dir,
    now: () => Date.now(),
    env,
  });
  return {
    backend,
    workingDir: dir,
    arm: (s) => void (env.KINE_FAKE_CLAUDE_SCENARIO = s),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
});
