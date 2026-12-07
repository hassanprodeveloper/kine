// One `claude -p` run (08 §4-§6): argv, env, stdin, stream parsing, result -> LlmResult or a coded rejection.
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ClaudeCliSettings, LlmRequest, LlmResult } from '@kine/schema';
import { KineErrorException, kineError } from '../../../errors';
import type { ProcessRunner } from '../../../host/ports';
import type { LlmRunCtx } from '../../backend';
import { buildArgs, userMessageLine } from './args';
import { BACKEND_ID } from './detect';
import { childEnv } from './env';
import { classifyRun } from './map-error';
import { systemWithSkills } from './skills-dir';
import { spawnTarget } from './spawn-target';
import { MalformedEvent, NdjsonSplitter, findResult, initInfo, parseUsageLimits, phaseOf, usageOf } from './stream';

/** DL-39 hint: shown by detect and carried by the `llm_incompatible` that a step run on an npm shim fails with. */
export const NPM_SHIM_HINT =
  'LLM steps need the native Claude Code installer (claude.exe). Install it from https://code.claude.com/docs/en/setup';

/** An npm `.cmd`/`.bat` shim: detect and auth only (DL-39, Q-1-87). */
export const isBatchShim = (path: string): boolean => /\.(cmd|bat)$/i.test(path);

export interface ClaudeBinary {
  path: string;
  version: string | null;
}

export interface RunDeps {
  runner: ProcessRunner;
  platform: NodeJS.Platform;
  now(): number;
  /** Base env before 08 §3 stripping. */
  env: Record<string, string | undefined>;
  tempDir: string;
  /** Test builds only: node binary that runs a `.mjs`/`.js` claude stand-in (Q-1-113). */
  scriptHost?: string;
  settings(): ClaudeCliSettings;
  /** The detected binary (cached by the backend); rejects with a coded error when claude is unusable. */
  binary(): Promise<ClaudeBinary>;
}

export interface RunMode {
  /** Follow-up turn in an existing session (`--resume`). */
  resume?: string;
  /** The stdin message; defaults to `req.user` plus the attachment list. */
  prompt?: string;
}

/** The user message for a new run: the step's text plus the project-relative files to Read (08 §9). */
export function composePrompt(req: LlmRequest): string {
  if (req.attachments.length === 0) return req.user;
  const files = req.attachments.map((a) => `- ${a.relPath} (${a.mime}): ${a.purpose}`).join('\n');
  return `${req.user}\n\nProject files to read:\n${files}`;
}

export async function runClaude(d: RunDeps, req: LlmRequest, ctx: LlmRunCtx, mode: RunMode = {}): Promise<LlmResult> {
  const bin = await d.binary();
  if (d.platform === 'win32' && isBatchShim(bin.path)) {
    // Step arguments cannot be passed through cmd.exe safely (DL-39): fail before spawning anything.
    throw kineError('llm_incompatible', NPM_SHIM_HINT, { scope: 'llm', at: d.now() });
  }
  if (ctx.signal.aborted) throw kineError('internal', 'aborted', { scope: 'llm', at: d.now() });

  // A missing project folder would surface as a spawn ENOENT, which reads as "claude not installed".
  if (statSync(req.workingDir, { throwIfNoEntry: false })?.isDirectory() !== true) {
    throw kineError('llm_failed', `Film folder not found: ${req.workingDir}`, { scope: 'llm', at: d.now() });
  }
  const settings = d.settings();
  const dir = mkdtempSync(join(d.tempDir, 'kine-claude-'));
  const startedAt = d.now();
  try {
    const systemFile = join(dir, 'system.md');
    writeFileSync(systemFile, systemWithSkills(req.system, req.skills));
    const args = buildArgs({ req, settings, systemFile, ...(mode.resume !== undefined ? { resume: mode.resume } : {}) });
    const splitter = new NdjsonSplitter();
    const emit = (events: Record<string, unknown>[]): void => {
      for (const event of events) {
        const limits = ctx.onUsageLimits ? parseUsageLimits(event, BACKEND_ID, d.now()) : null;
        if (limits !== null) ctx.onUsageLimits?.(limits);
        const phase = phaseOf(event);
        ctx.onProgress({ kind: 'event', event, ...(phase !== undefined ? { phase } : {}) });
      }
    };
    const target = spawnTarget(d.platform, bin.path, args, d.scriptHost);
    const r = await d.runner.spawn(target.file, target.args, {
      cwd: req.workingDir,
      env: { ...childEnv({ configDir: settings.configDir }, d.env, { runId: req.runId, platform: d.platform }), ...target.env },
      stdin: userMessageLine(mode.prompt ?? composePrompt(req)),
      timeoutMs: req.timeoutMs,
      signal: ctx.signal,
      onSpawn: (pid) => ctx.onPid?.(pid),
      onStdout: (c) => emit(splitter.push(c)),
      onStderr: (text) => ctx.onProgress({ kind: 'stderr', text }),
    });
    emit(splitter.end());
    for (const line of splitter.stderr) ctx.onProgress({ kind: 'stderr', text: `${line}\n` });
    // Cancel and the runner's step timer both abort the signal; the runner decides which one it was.
    if (ctx.signal.aborted) throw kineError('internal', 'aborted', { scope: 'llm', at: d.now() });

    let result: ReturnType<typeof findResult>;
    let init: ReturnType<typeof initInfo>;
    try {
      result = findResult(splitter.events);
      init = initInfo(splitter.events);
    } catch (e) {
      if (!(e instanceof MalformedEvent)) throw e;
      throw kineError('llm_failed', e.message, { scope: 'llm', retryable: true, at: d.now() });
    }
    const failure = classifyRun({
      result,
      exitCode: r.code,
      signal: r.signal,
      stderr: r.stderr,
      elapsedMs: d.now() - startedAt,
      timeoutMs: req.timeoutMs,
      resume: mode.resume !== undefined,
      now: d.now,
    });
    if (failure !== null) throw new KineErrorException(failure);

    const out: LlmResult = {
      // `structured_output` is absent when the model's output was invalid: null fails the runner's zod check and retries.
      output: result?.structured_output ?? null,
      session: mode.resume ?? req.sessionId,
      backendVersion: init.version ?? bin.version ?? 'unknown',
    };
    if (result?.result !== undefined) out.text = result.result;
    if (result?.usage !== undefined) out.usage = result.usage;
    if (result !== undefined) Object.assign(out, usageOf(result));
    // The CLI's client-side estimate, not billing (08 §5).
    if (result?.total_cost_usd !== undefined) out.costEstimateUsd = result.total_cost_usd;
    if (init.model !== undefined) out.model = init.model;
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
