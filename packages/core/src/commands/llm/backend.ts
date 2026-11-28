// DL-40: the optional `backend` field of the llm commands. Omitted = the default backend; an unregistered id is
// `invalid_request` and the handler must call this before touching any state.
import { kineError } from '../../errors';
import type { HandlerCtx } from '../define';

export function assertBackend(ctx: HandlerCtx, id: string | undefined): void {
  if (id === undefined) return;
  if (!ctx.engine.get('llmRegistry').list().some((b) => b.id === id)) {
    throw kineError('invalid_request', `unknown llm backend "${id}"`, { scope: 'llm' });
  }
}
