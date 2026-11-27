// One file per query (DL-22): core/queries/<name>.ts exports `query = defineQuery({...})`;
// core/queries/registry.ts discovers them (Q-1-21).
import type * as z from 'zod';
import type { HandlerCtx, StreamKind } from '../commands/define';

export interface QueryDef<P extends z.ZodType = z.ZodType, R extends z.ZodType = z.ZodType> {
  type: string;
  payload: P;
  result: R;
  stream: StreamKind;
  handle(ctx: HandlerCtx, payload: z.output<P>): Promise<z.input<R>> | z.input<R>;
}

export const defineQuery = <P extends z.ZodType, R extends z.ZodType>(
  def: QueryDef<P, R>,
): QueryDef<P, R> => def;
