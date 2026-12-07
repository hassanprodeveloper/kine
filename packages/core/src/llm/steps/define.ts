// Step definition (08 "Responsibilities", §7): backend-agnostic. A step knows its schemas, instructions, context
// builder, requirements and hints; it never knows which backend runs it and contains no CLI flags or vendor names.
import * as z from 'zod';
import type { LlmRequest } from '@kine/schema';
import type { ProjectTx } from '../../project/hooks';
import type { OpenProject } from '../../project/service';

/** Per-step timeouts (08 §6 "Process rules"). */
export const TIMEOUT_TEXT_MS = 180_000;
export const TIMEOUT_EXTRACT_MS = 300_000;
export const TIMEOUT_REVIEW_MS = 240_000;
export const TIMEOUT_SCRIPT_WRITE_MS = 900_000;

export interface StepRequirements {
  /** Needs a backend that can look at images (`capabilities.vision`). */
  vision?: boolean;
  /** Reads project files itself (`fileAccess`); `inline-only` backends inline the attachments instead. */
  files?: boolean;
}

export interface StepContextEnv {
  /** Absolute project folder. */
  projectRoot: string;
}

export interface StepContext {
  /** The user text of the call (film context, scene, ... assembled per 08 §9). */
  user: string;
  /** Project-relative paths only (08 "Capability matching": steps always pass relative paths). */
  attachments?: LlmRequest['attachments'];
}

export interface StepSuccessEnv<I> {
  project: OpenProject;
  /** Runner clock, ms epoch. */
  now: number;
  input: I;
}

export type StepScope = 'film' | 'studio' | 'app';

/** Whether a step joins the film session (spec 18 §4.3). */
export type StepSession = 'film' | 'fresh';

export interface StepDef<I, O> {
  /** e.g. `script.extract`; becomes the output JSON Schema `title` (Q-1-49). */
  id: string;
  /** Who the step works for (DL-97 (5)): `film` steps get the film preamble from the runner; `studio` and `app` do not. */
  scope: StepScope;
  /** Joins the film session (`film`, default for `film` steps) or runs in a fresh process (`fresh`, default otherwise). */
  session?: StepSession;
  input: z.ZodType<I>;
  output: z.ZodType<O>;
  /** System text of the step (no backend or vendor specifics). */
  instructions: string;
  buildContext(input: I, env: StepContextEnv): StepContext | Promise<StepContext>;
  requires?: StepRequirements;
  /** Hint; the runner passes it only when the backend lists it in `effortLevels`. */
  effort: string;
  maxTurns: number;
  /** Defaults to the 180 s text-step timeout. */
  timeoutMs?: number;
  /** Extra checks on a schema-valid output. Returns issue texts; empty = ok. Issues trigger the same retry as zod issues. */
  postValidate?(output: O, input: I): string[];
  /**
   * Persists a validated output (Q-1-111). Runs inside the one transaction that marks the `llm_run` succeeded and
   * moves the node to `ready`, so the data and `ready` commit together. Events go through `env.project.events.emit`
   * (staged in this transaction). A throw rolls everything back and ends the run `failed` (node `failed`).
   */
  onSuccess?(tx: ProjectTx, output: O, env: StepSuccessEnv<I>): void;
}

export interface Step<I, O> extends StepDef<I, O> {
  requires: StepRequirements;
  timeoutMs: number;
  session: StepSession;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- registry holds steps of every input/output type
export type AnyStep = Step<any, any>;

export function defineStep<I, O>(def: StepDef<I, O>): Step<I, O> {
  if (def.session === 'film' && def.scope !== 'film') throw new Error(`step ${def.id}: session 'film' needs scope 'film'`);
  const session: StepSession = def.session ?? (def.scope === 'film' ? 'film' : 'fresh');
  return { ...def, session, requires: def.requires ?? {}, timeoutMs: def.timeoutMs ?? TIMEOUT_TEXT_MS };
}

const schemas = new WeakMap<AnyStep, Record<string, unknown>>();

/** Output JSON Schema with top-level `title = step.id` (Q-1-49), via `z.toJSONSchema` draft-07 (01 §2, DL-67). Cached per step. */
export function outputJsonSchema(step: AnyStep): Record<string, unknown> {
  let s = schemas.get(step);
  if (s === undefined) {
    s = z.toJSONSchema((step.output as z.ZodType).meta({ title: step.id }), { target: 'draft-7' }) as Record<string, unknown>;
    schemas.set(step, s);
  }
  return s;
}
