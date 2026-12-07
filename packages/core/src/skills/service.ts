// Glue shared by the skill commands: roots + state from the engine, state back to settings with one event.
import type { HandlerCtx } from '../commands/define';
import { kineError } from '../errors';
import { SKILL_ERRORS, type SkillErrorCode } from './validate';
import type { SkillRoots, SkillState } from './store';

export const skillRoots = (ctx: HandlerCtx): SkillRoots => ({ userData: ctx.engine.paths.userData, resources: ctx.engine.paths.resources });

export function skillState(ctx: HandlerCtx): SkillState {
  const s = ctx.engine.get('settings');
  return { added: s.get('skills.added'), disabled: s.get('skills.disabled'), imported: s.get('skills.imported') };
}

export function saveSkillState(ctx: HandlerCtx, next: SkillState): void {
  const { engine } = ctx;
  const settings = engine.get('settings');
  const events = engine.get('appEvents');
  events.transaction(
    (fn) => engine.get('appDb').sqlite.transaction(fn)(),
    () => {
      const cur = skillState(ctx);
      const changes: Record<string, unknown> = {};
      if (JSON.stringify(cur.added) !== JSON.stringify(next.added)) {
        settings.set('skills.added', { ...next.added });
        changes['skills.added'] = { ...next.added };
      }
      if (JSON.stringify(cur.disabled) !== JSON.stringify(next.disabled)) {
        settings.set('skills.disabled', [...next.disabled]);
        changes['skills.disabled'] = [...next.disabled];
      }
      if (JSON.stringify(cur.imported) !== JSON.stringify(next.imported ?? cur.imported)) {
        settings.set('skills.imported', { ...next.imported });
        changes['skills.imported'] = { ...next.imported };
      }
      if (Object.keys(changes).length > 0)
        events.emit(
          [{ type: 'settings.updated', entityId: 'settings', data: { changes } }],
          ctx.commandId !== undefined ? { commandId: ctx.commandId } : {},
        );
    },
  );
}

/** Validation codes ride in `providerCode` (11 §4) so the form can show the message under the right field. */
export function skillFailure(ctx: HandlerCtx, code: SkillErrorCode | 'built_in' | 'not_found'): never {
  if (code === 'built_in') throw kineError('invalid_request', 'Built-in skills are read-only; duplicate it first', { at: ctx.now, providerCode: code });
  if (code === 'not_found') throw kineError('invalid_request', 'No skill with this name', { at: ctx.now, providerCode: code });
  throw kineError('invalid_request', SKILL_ERRORS[code], { at: ctx.now, providerCode: code });
}
