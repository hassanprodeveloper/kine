// claude-cli backend (08 §1-§6). `run` lands with 1.21b.
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import {
  ClaudeCliSettingsSchema,
  type BackendStatus,
  type KineError,
  type LlmCapabilities,
} from '@kine/schema';
import { KineErrorException, kineError } from '../../../errors';
import type { ProcessRunner } from '../../../host/ports';
import type { LlmBackend } from '../../backend';
import { checkClaudeAuth, testClaude, type ClaudeRunDeps } from './auth';
import { BACKEND_ID, detectClaudeCli, type DetectDeps } from './detect';
import { childEnv } from './env';
import { openClaudeLogin } from './login';

export const CLAUDE_CLI_CAPABILITIES: LlmCapabilities = {
  structuredOutput: 'native-schema',
  vision: true,
  fileAccess: 'tool-read',
  sessions: true,
  streaming: true,
  effortLevels: ['low', 'medium', 'high', 'xhigh', 'max'],
  models: 'free-text',
  usage: 'cost-estimate',
};

export interface ClaudeCliDeps {
  runner: ProcessRunner;
  /** Current `llm.claude-cli.path` setting ('' = unset). */
  getOverridePath(): string;
  /** Current `llm.claude-cli.configDir` setting ('' = unset, the default). */
  getConfigDir?(): string;
  /** Where the macOS login `.command` file goes (defaults to the OS temp dir). */
  tempDir?: string;
  now(): number;
  platform?: NodeJS.Platform;
  home?: string;
  env?: Record<string, string | undefined>;
  fileExists?(path: string): boolean;
}

const isFile = (p: string): boolean => statSync(p, { throwIfNoEntry: false })?.isFile() === true;

const missing = (what: string): KineErrorException =>
  kineError('llm_capability_missing', `claude-cli ${what} is not implemented yet`, { scope: 'llm' });

export function createClaudeCliBackend(deps: ClaudeCliDeps): LlmBackend {
  const detectDeps = (): DetectDeps => ({
    runner: deps.runner,
    platform: deps.platform ?? process.platform,
    home: deps.home ?? homedir(),
    env: deps.env ?? process.env,
    overridePath: deps.getOverridePath(),
    fileExists: deps.fileExists ?? isFile,
    now: deps.now,
  });
  const platform = (): NodeJS.Platform => deps.platform ?? process.platform;
  /** Same computed env for status, ping and steps (08 §3). */
  const runDeps = (path: string): ClaudeRunDeps => ({
    runner: deps.runner,
    platform: platform(),
    path,
    env: childEnv({ configDir: deps.getConfigDir?.() ?? '' }, deps.env ?? process.env, { platform: platform() }),
    now: deps.now,
  });
  /** The last login `.command` file; Terminal reads it after `open` returns, so it is removed on the next call. */
  let lastLoginScript: string | null = null;
  const detect = (): Promise<BackendStatus> => detectClaudeCli(detectDeps());
  return {
    id: BACKEND_ID,
    displayName: 'Claude Code',
    auth: 'cli-login',
    settingsSchema: ClaudeCliSettingsSchema,
    capabilities: () => Promise.resolve(CLAUDE_CLI_CAPABILITIES),
    detect,
    async checkAuth() {
      const base = await detect();
      return base.path === null ? base : checkClaudeAuth(runDeps(base.path), base);
    },
    async test() {
      const base = await detect();
      return base.path === null ? base : testClaude(runDeps(base.path), base);
    },
    async openLogin() {
      const found = await detect();
      lastLoginScript = await openClaudeLogin(
        {
        runner: deps.runner,
        platform: platform(),
        tempDir: deps.tempDir ?? tmpdir(),
        claudePath: found.path,
        now: deps.now,
        writeFile: (path, content, mode) => {
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, content, { mode, flag: 'wx' });
        },
        removeFile: (path) => rmSync(path, { force: true }),
      },
        lastLoginScript,
      );
    },
    run: () => Promise.reject(missing('run')),
    mapError(err: unknown): KineError {
      if (err instanceof KineErrorException) return err.kine;
      const message = err instanceof Error ? err.message : String(err);
      return kineError('llm_failed', message, { scope: 'llm', at: deps.now() }).kine;
    },
  };
}
