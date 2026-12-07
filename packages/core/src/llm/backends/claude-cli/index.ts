// claude-cli backend (08 §1-§6).
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import {
  ClaudeCliSettingsSchema,
  type BackendStatus,
  type KineError,
  type ClaudeCliSettings,
  type LlmCapabilities,
  type LlmRequest,
  type LlmUsageLimits,
} from '@kine/schema';
import { KineErrorException, kineError } from '../../../errors';
import type { ProcessRunner } from '../../../host/ports';
import type { LlmBackend, LlmRunCtx } from '../../backend';
import { checkClaudeAuth, testClaude, type ClaudeRunDeps } from './auth';
import { BACKEND_ID, detectClaudeCli, type DetectDeps } from './detect';
import { childEnv } from './env';
import { CLAUDE_EFFORT_LEVELS, CLAUDE_MODELS } from './models';
import { openClaudeLogin } from './login';
import { SessionMissing, mapClaudeError } from './map-error';
import { NPM_SHIM_HINT, composePrompt, isBatchShim, runClaude, type ClaudeBinary, type RunDeps } from './run';

export const CLAUDE_CLI_CAPABILITIES: LlmCapabilities = {
  structuredOutput: 'native-schema',
  vision: true,
  fileAccess: 'tool-read',
  sessions: true,
  streaming: true,
  effortLevels: CLAUDE_EFFORT_LEVELS,
  models: CLAUDE_MODELS.map((m) => m.id),
  modelLabels: Object.fromEntries(CLAUDE_MODELS.map((m) => [m.id, m.label])),
  usage: 'cost-estimate',
  contextMode: 'session',
};

export interface ClaudeCliDeps {
  runner: ProcessRunner;
  /** Current `llm.claude-cli.path` setting ('' = unset). */
  getOverridePath(): string;
  /** Current `llm.claude-cli.configDir` setting ('' = unset, the default). */
  getConfigDir?(): string;
  /** Current `llm.claude-cli` settings: model, effort, inheritUserConfig (08 §4). Defaults apply when omitted. */
  getSettings?(): Partial<ClaudeCliSettings>;
  /** Where the macOS login `.command` file goes (defaults to the OS temp dir). */
  tempDir?: string;
  now(): number;
  /** DL-81: a usage reading from the Test ping (`llm.test`); run readings go through `LlmRunCtx.onUsageLimits`. */
  onUsageLimits?(limits: LlmUsageLimits): void;
  platform?: NodeJS.Platform;
  home?: string;
  env?: Record<string, string | undefined>;
  fileExists?(path: string): boolean;
  /**
   * Test builds only (`boot.testMode`, Q-1-113): run a `.mjs`/`.js` claude stand-in with this node binary
   * (no cmd.exe). Leave unset in release builds; a script path is then an ordinary file path.
   */
  scriptHost?: string;
}

const isFile = (p: string): boolean => statSync(p, { throwIfNoEntry: false })?.isFile() === true;

/** Requests kept so `continue` can resend the same flags and schema, and fall back to a fresh run (08 §5). */
const MAX_SESSIONS = 32;

export function createClaudeCliBackend(deps: ClaudeCliDeps): LlmBackend {
  const detectDeps = (): DetectDeps => ({
    runner: deps.runner,
    platform: deps.platform ?? process.platform,
    home: deps.home ?? homedir(),
    env: deps.env ?? process.env,
    overridePath: deps.getOverridePath(),
    fileExists: deps.fileExists ?? isFile,
    ...(deps.scriptHost !== undefined ? { scriptHost: deps.scriptHost } : {}),
    now: deps.now,
  });
  const platform = (): NodeJS.Platform => deps.platform ?? process.platform;
  /** Same computed env for status, ping and steps (08 §3). */
  const runDeps = (path: string): ClaudeRunDeps => ({
    runner: deps.runner,
    platform: platform(),
    path,
    env: childEnv({ configDir: deps.getConfigDir?.() ?? '' }, deps.env ?? process.env, { platform: platform() }),
    ...(deps.scriptHost !== undefined ? { scriptHost: deps.scriptHost } : {}),
    now: deps.now,
    ...(deps.onUsageLimits !== undefined ? { onUsageLimits: deps.onUsageLimits } : {}),
  });
  /** The last login `.command` file; Terminal reads it after `open` returns, so it is removed on the next call. */
  let lastLoginScript: string | null = null;
  /** The binary of the last successful detect; steps reuse it instead of probing `--version`/`--help` per run. */
  let known: (ClaudeBinary & { override: string }) | null = null;
  const detect = async (): Promise<BackendStatus> => {
    const status = await detectClaudeCli(detectDeps());
    known = status.status === 'installed' && status.path !== null ? { path: status.path, version: status.version, override: deps.getOverridePath() } : null;
    // DL-39 (Q-1-87): an npm shim stays detect/auth-only; say so where the user sees the status.
    if (known !== null && platform() === 'win32' && isBatchShim(known.path) && status.hint === undefined) return { ...status, hint: NPM_SHIM_HINT };
    return status;
  };
  const binary = async (): Promise<ClaudeBinary> => {
    if (known !== null && known.override === deps.getOverridePath()) return known;
    const status = await detect();
    if (status.status === 'not_installed') throw kineError('llm_not_installed', 'Claude Code is not installed', { scope: 'llm', at: deps.now() });
    if (status.status === 'outdated' || status.path === null) {
      throw status.error !== undefined ? new KineErrorException(status.error) : kineError('llm_incompatible', 'Claude Code cannot be used', { scope: 'llm', at: deps.now() });
    }
    return { path: status.path, version: status.version };
  };
  const settings = (): ClaudeCliSettings => ({
    ...ClaudeCliSettingsSchema.parse({}),
    ...deps.getSettings?.(),
    configDir: deps.getConfigDir?.() ?? deps.getSettings?.().configDir ?? '',
  });
  const run: RunDeps = {
    runner: deps.runner,
    platform: platform(),
    now: deps.now,
    env: deps.env ?? process.env,
    tempDir: deps.tempDir ?? tmpdir(),
    ...(deps.scriptHost !== undefined ? { scriptHost: deps.scriptHost } : {}),
    settings,
    binary,
  };
  const sessions = new Map<string, LlmRequest>();
  const remember = (req: LlmRequest): void => {
    sessions.set(req.sessionId, req);
    if (sessions.size > MAX_SESSIONS) {
      const oldest = sessions.keys().next();
      if (!oldest.done) sessions.delete(oldest.value);
    }
  };
  /** A run that lost its binary (uninstalled since detect) must re-detect next time. */
  const forgetOnMissing = (e: unknown): never => {
    if ((e as { code?: unknown } | null)?.code === 'ENOENT') known = null;
    throw e;
  };
  return {
    id: BACKEND_ID,
    displayName: 'Claude Code',
    auth: 'cli-login',
    settingsSchema: ClaudeCliSettingsSchema,
    capabilities: () => Promise.resolve(CLAUDE_CLI_CAPABILITIES),
    paths: { resume: true, images: true },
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
    async run(req: LlmRequest, ctx: LlmRunCtx) {
      if (req.resume !== undefined) {
        // A follow-up turn of the film session (spec 18 §4): continue `resume`, with this turn's own schema, model and effort.
        const session = req.resume;
        remember({ ...req, sessionId: session });
        return runClaude(run, req, ctx, { resume: session, prompt: composePrompt(req) }).catch((e: unknown) => {
          sessions.delete(session);
          if (e instanceof SessionMissing) {
            throw kineError('llm_failed', 'The film session was not found', { scope: 'llm', at: deps.now(), providerCode: 'session_missing', retryable: true });
          }
          return forgetOnMissing(e);
        });
      }
      remember(req);
      // Kept after success for the one `continue` the runner may send; a failed run has no session worth resuming.
      return runClaude(run, req, ctx).catch((e: unknown) => {
        sessions.delete(req.sessionId);
        return forgetOnMissing(e);
      });
    },
    /** Retry turn via `--resume`; an unknown session falls back to a fresh run with the issues appended (08 §5). */
    async continue(session: string, message: string, ctx: LlmRunCtx) {
      const req = sessions.get(session);
      if (req === undefined) throw kineError('llm_failed', `unknown session ${session}`, { scope: 'llm', at: deps.now() });
      // The retry is the last turn: the entry goes whatever the outcome.
      sessions.delete(session);
      try {
        return await runClaude(run, req, ctx, { resume: session, prompt: message });
      } catch (e) {
        if (!(e instanceof SessionMissing)) return forgetOnMissing(e);
      }
      const fresh: LlmRequest = { ...req, sessionId: randomUUID(), user: `${composePrompt(req)}\n\n${message}` };
      return runClaude(run, fresh, ctx, { prompt: fresh.user });
    },
    mapError: (err: unknown): KineError => mapClaudeError(err, deps.now),
  };
}
