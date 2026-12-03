// One file per command handler (DL-22): core/commands/<namespace>/<verb>.ts exports
// `command = defineCommand({...})`; core/commands/registry.ts discovers them (Q-1-21).
import type * as z from 'zod';
import type { EngineContext } from '../modules';

export type StreamKind = 'app' | 'project';

// 03 §1 "Handlers get ctx = { client, commandId, now }" (+ engine, projectId; V2-5).
export interface HandlerCtx {
  client: { id: string; permissions: string[] };
  commandId?: string;
  now: number;
  engine: EngineContext;
  projectId?: string;
}

export interface CommandDef<P extends z.ZodType = z.ZodType, R extends z.ZodType = z.ZodType> {
  type: string;
  payload: P;
  result: R;
  stream: StreamKind;
  handle(ctx: HandlerCtx, payload: z.output<P>): Promise<z.input<R>> | z.input<R>;
}

export const defineCommand = <P extends z.ZodType, R extends z.ZodType>(
  def: CommandDef<P, R>,
): CommandDef<P, R> => def;
