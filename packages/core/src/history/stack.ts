// Undo/redo stacks (04 §9): per open project session, in memory only. A closed project drops its OpenProject object, so its stacks go with it.
// A command records its inverse through `recordInverse`; undo/redo replay a stored command through the registry with recording off.
import type { HandlerCtx } from '../commands/define';
import { discoverCommands } from '../commands/registry';
import { kineError } from '../errors';
import type { OpenProject } from '../project/service';

export interface Step {
  type: string;
  payload: unknown;
  /** In-memory only: when set, undo/redo runs this instead of replaying the command (the stacks are never persisted). */
  apply?: (ctx: HandlerCtx) => void | Promise<void>;
}
interface Entry {
  type: string;
  undo: Step;
  redo: Step;
}
interface State {
  undo: Entry[];
  redo: Entry[];
  replaying: boolean;
}

/** Oldest entries fall off past this. */
export const HISTORY_LIMIT = 100;
const states = new WeakMap<OpenProject, State>();
const stateOf = (open: OpenProject): State => {
  let s = states.get(open);
  if (s === undefined) states.set(open, (s = { undo: [], redo: [], replaying: false }));
  return s;
};

/** Called by an undoable command after it changed something: `undo` restores the prior state, `redo` repeats the edit. A new edit clears redo. */
export function recordInverse(open: OpenProject, type: string, undo: Step, redo: Step): void {
  const s = stateOf(open);
  if (s.replaying) return;
  s.undo.push({ type, undo, redo });
  if (s.undo.length > HISTORY_LIMIT) s.undo.shift();
  s.redo.length = 0;
}

export const historyFlags = (open: OpenProject): { canUndo: boolean; canRedo: boolean } => {
  const s = stateOf(open);
  return { canUndo: s.undo.length > 0, canRedo: s.redo.length > 0 };
};

/** Pops one entry and replays it. An entry that no longer applies (a scene approved since) is dropped and its error surfaces. */
export async function stepHistory(ctx: HandlerCtx, open: OpenProject, dir: 'undo' | 'redo') {
  const s = stateOf(open);
  const from = dir === 'undo' ? s.undo : s.redo;
  const entry = from.pop();
  if (entry === undefined) return { applied: null, ...historyFlags(open) };
  const step = dir === 'undo' ? entry.undo : entry.redo;
  const def = step.apply === undefined ? discoverCommands().get(step.type) : undefined;
  if (def === undefined && step.apply === undefined) throw kineError('internal', `history: unknown command ${step.type}`, { at: ctx.now });
  const rest: HandlerCtx = { client: ctx.client, now: ctx.now, engine: ctx.engine, ...(ctx.projectId !== undefined ? { projectId: ctx.projectId } : {}) };
  s.replaying = true;
  let pending: unknown;
  try {
    pending = step.apply !== undefined ? step.apply(rest) : def!.handle(rest, def!.payload.parse(step.payload));
  } finally {
    s.replaying = false; // handlers record synchronously, so the flag only needs to cover the call itself
  }
  await pending;
  (dir === 'undo' ? s.redo : s.undo).push(entry);
  return { applied: entry.type, ...historyFlags(open) };
}
