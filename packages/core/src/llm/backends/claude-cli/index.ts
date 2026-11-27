// claude-cli backend (08 §1-§6). Only `detect`, `capabilities` and `mapError` are implemented here;
// `checkAuth`/`test` land with 1.12 and `run` with 1.21b.
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import {
  ClaudeCliSettingsSchema,
  type BackendStatus,
  type KineError,
  type LlmCapabilities,
} from '@kine/schema';
import { KineErrorException, kineError } from '../../../errors';
import type { ProcessRunner } from '../../../host/ports';
import type { LlmBackend } from '../../backend';
import { BACKEND_ID, detectClaudeCli, type DetectDeps } from './detect';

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
  return {
    id: BACKEND_ID,
    displayName: 'Claude Code',
    auth: 'cli-login',
    settingsSchema: ClaudeCliSettingsSchema,
    capabilities: () => Promise.resolve(CLAUDE_CLI_CAPABILITIES),
    detect: (): Promise<BackendStatus> => detectClaudeCli(detectDeps()),
    checkAuth: () => Promise.reject(missing('checkAuth')),
    test: () => Promise.reject(missing('test')),
    run: () => Promise.reject(missing('run')),
    mapError(err: unknown): KineError {
      if (err instanceof KineErrorException) return err.kine;
      const message = err instanceof Error ? err.message : String(err);
      return kineError('llm_failed', message, { scope: 'llm', at: deps.now() }).kine;
    },
  };
}
