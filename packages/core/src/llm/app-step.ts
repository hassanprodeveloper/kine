// Runs one `app`-scope step outside the film runner (A-FB4-T03-1): no project, no node, no `llm_run` row (A-FB4-T03-3).
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import type { KineError, LlmRequest } from '@kine/schema';
import { ulid } from 'ulid';
import { KineErrorException, kineError } from '../errors';
import type { LlmBackend } from './backend';
import { retryMessage } from './runner';
import { outputJsonSchema, type AnyStep } from './steps/define';

export interface AppStepOpts {
  backend: LlmBackend;
  model?: string;
  signal?: AbortSignal;
  /** An empty folder the model works in (`<userData>/llm-app/`); created on demand. */
  workingDir: string;
  newId?: () => string;
}

export type AppStepResult<O> = { ok: true; output: O } | { ok: false; error: KineError };

export async function runAppStep<I, O>(step: AnyStep, input: I, opts: AppStepOpts): Promise<AppStepResult<O>> {
  if (step.scope !== 'app') throw kineError('invalid_request', `step "${step.id}" is not app-scope`, { scope: 'llm' });
  const parsed = step.input.parse(input);
  const { backend } = opts;
  const newId = opts.newId ?? ulid;
  try {
    const caps = await backend.capabilities();
    mkdirSync(opts.workingDir, { recursive: true });
    const context = await step.buildContext(parsed, { projectRoot: opts.workingDir });
    const signal = opts.signal ?? new AbortController().signal;
    let user = context.user;
    let issues: string[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      const req: LlmRequest = {
        stepId: step.id,
        runId: newId(),
        sessionId: randomUUID(),
        system: step.instructions,
        user,
        attachments: [],
        outputSchema: outputJsonSchema(step),
        workingDir: opts.workingDir,
        timeoutMs: step.timeoutMs,
        maxTurns: step.maxTurns,
      };
      if (caps.effortLevels?.includes(step.effort) === true) req.effort = step.effort;
      if (opts.model !== undefined) req.model = opts.model;
      const result = await backend.run(req, { signal, onProgress: () => undefined });
      const z = step.output.safeParse(result.output);
      issues = z.success ? step.postValidate?.(z.data, parsed) ?? [] : z.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
      if (z.success && issues.length === 0) return { ok: true, output: z.data as O };
      user = `${context.user}\n\n${retryMessage(issues)}`;
    }
    return { ok: false, error: kineError('llm_invalid_output', `output failed validation: ${issues.join('; ')}`, { scope: 'llm' }).kine };
  } catch (err) {
    if (err instanceof KineErrorException && err.kine.code === 'invalid_request') throw err;
    return { ok: false, error: backend.mapError(err) };
  }
}
