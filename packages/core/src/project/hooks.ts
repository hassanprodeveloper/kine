// Project lifecycle hooks (Q-1-48, DL-22): one file per hook under `project/hooks/<name>.ts`, each
// exporting `hook = defineProjectHook({ id, onCreate?, onOpen? })`. The service globs them, runs them
// inside the create/open transaction in file-name order, and nobody edits a central list.
// The glob lives in service.ts: hook files import this file, so it must not import them back.
import type { Event } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';
import type { EmitInput } from '../events/log';
import type { ProjectOrm } from './db';

/** The open transaction's connection: hooks write through it so everything commits (or not) together. */
export interface ProjectTx {
  readonly sqlite: SqliteDb;
  readonly orm: ProjectOrm;
}

export interface ProjectHookContext {
  readonly projectId: string;
  /** Absolute project folder. */
  readonly root: string;
  /** Engine clock, ms epoch. */
  readonly now: number;
  /** Validates, persists (in this transaction) and stages events; they publish after commit. */
  emit(inputs: EmitInput[]): Event[];
}

export interface ProjectHook {
  id: string;
  onCreate?(tx: ProjectTx, ctx: ProjectHookContext): void;
  onOpen?(tx: ProjectTx, ctx: ProjectHookContext): void;
}

export const defineProjectHook = (h: ProjectHook): ProjectHook => h;

export type HookFile = { hook?: ProjectHook };

export function buildHooks(files: Record<string, HookFile>): ProjectHook[] {
  const seen = new Set<string>();
  const out: ProjectHook[] = [];
  for (const file of Object.keys(files).sort()) {
    const hook = files[file]?.hook;
    if (hook === undefined) continue;
    if (seen.has(hook.id)) throw new Error(`duplicate project hook id "${hook.id}" (${file})`);
    seen.add(hook.id);
    out.push(hook);
  }
  return out;
}

export function runHooks(
  hooks: readonly ProjectHook[],
  phase: 'onCreate' | 'onOpen',
  tx: ProjectTx,
  ctx: ProjectHookContext,
): void {
  for (const h of hooks) h[phase]?.(tx, ctx);
}
