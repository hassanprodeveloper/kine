// Command manager (E3-T01b, A-E3-2). Ported from upstream `core/managers/commands.ts`, `commands/base-command.ts`,
// `commands/batch-command.ts` and `commands/timeline/tracks-snapshot.ts` (opencut-classic, MIT, see licenses/opencut-classic).
// The classes and the `EditorCore` singleton became a pure manager over a project accessor; snapshots became id-keyed patches.
import type { EditorElement, EditorProject } from '@kine/schema';
import { applyRippleAdjustments } from '../timeline/ripple/apply';
import { computeRippleAdjustments } from '../timeline/ripple/diff';
import { applyPatch, diffProject, invertPatch, isEmpty, type ProjectPatch } from './patch';
import type { Command, EditContext, EditResult } from './types';

interface Entry {
  label: string;
  patch: ProjectPatch;
  selectionBefore: readonly string[];
  selectionAfter?: readonly string[];
}
/** What a step changed: the new project, the patch to queue for saving (forward onto the previous server state) and a selection when one is restored. */
export interface Applied {
  project: EditorProject;
  patch: ProjectPatch;
  selection?: readonly string[];
}

export interface CommandManager {
  execute(cmd: Command, ctx: EditContext): Applied | false;
  /** One history entry for several commands (upstream `BatchCommand`). */
  batch(cmds: readonly Command[], ctx: EditContext, label?: string): Applied | false;
  undo(): Applied | null;
  redo(): Applied | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoLabel: string | null;
  readonly redoLabel: string | null;
  clear(): void;
  /** Ripple mode (upstream `applyRippleIfEnabled`): an edit closes or opens the gaps it makes, in the same history entry. Session only. */
  rippleEnabled: boolean;
}

/** Upstream `BatchCommand`: run in order, the latest command that set a selection wins; `null` results are skipped. */
export function batchCommand(cmds: readonly Command[], label = cmds[0]?.label ?? 'Edit'): Command {
  return {
    label,
    apply(project, ctx) {
      let cur: EditResult = { project, targets: [] };
      let done = false;
      for (const c of cmds) {
        const r = c.apply(cur.project, ctx);
        if (r === null) continue;
        done = true;
        const next: EditResult = { project: r.project, targets: [...new Set([...cur.targets, ...r.targets])] };
        const selection = r.selection ?? cur.selection;
        cur = selection === undefined ? next : { ...next, selection };
      }
      return done ? cur : null;
    },
  };
}

function flipOrigin(project: EditorProject, targets: readonly string[]): EditorProject {
  if (targets.length === 0) return project;
  const ids = new Set(targets);
  const flip = (el: EditorElement): EditorElement => (ids.has(el.id) && el.type !== 'placeholder' && el.origin !== 'user' ? { ...el, origin: 'user' } : el);
  const track = <T extends { elements: EditorElement[] }>(t: T): T => ({ ...t, elements: t.elements.map(flip) });
  return { ...project, tracks: { main: track(project.tracks.main), overlay: project.tracks.overlay.map(track), audio: project.tracks.audio.map(track) } };
}

export function createCommandManager(getProject: () => EditorProject): CommandManager {
  let history: Entry[] = [];
  let redoStack: Entry[] = [];

  const manager: CommandManager = {
    rippleEnabled: false,
    execute(cmd, ctx) {
      const before = getProject();
      const r = cmd.apply(before, ctx);
      if (r === null) return false;
      // A move between tracks reads as a removal to the ripple diff, so moves and nudges never ripple (E3-T03a note).
      const rippled = manager.rippleEnabled && cmd.label !== 'Move' && cmd.label !== 'Nudge' ? { ...r.project, tracks: applyRippleAdjustments(r.project.tracks, computeRippleAdjustments(before.tracks, r.project.tracks)) } : r.project;
      const project = flipOrigin(rippled, r.targets);
      const patch = diffProject(before, project);
      if (isEmpty(patch)) return false;
      const entry: Entry = { label: cmd.label, patch, selectionBefore: [...ctx.selectedIds] };
      if (r.selection !== undefined) entry.selectionAfter = [...r.selection];
      history.push(entry);
      redoStack = [];
      return entry.selectionAfter === undefined ? { project, patch } : { project, patch, selection: entry.selectionAfter };
    },
    batch: (cmds, ctx, label) => manager.execute(batchCommand(cmds, label), ctx),
    undo() {
      const entry = history.pop();
      if (entry === undefined) return null;
      redoStack.push(entry);
      const project = applyPatch(getProject(), entry.patch, 'inverse');
      const patch = invertPatch(entry.patch);
      // Upstream: restore the selection only for commands that set one.
      return entry.selectionAfter === undefined ? { project, patch } : { project, patch, selection: entry.selectionBefore };
    },
    redo() {
      const entry = redoStack.pop();
      if (entry === undefined) return null;
      history.push(entry);
      const project = applyPatch(getProject(), entry.patch, 'forward');
      return entry.selectionAfter === undefined ? { project, patch: entry.patch } : { project, patch: entry.patch, selection: entry.selectionAfter };
    },
    get canUndo() {
      return history.length > 0;
    },
    get canRedo() {
      return redoStack.length > 0;
    },
    get undoLabel() {
      return history.at(-1)?.label ?? null;
    },
    get redoLabel() {
      return redoStack.at(-1)?.label ?? null;
    },
    clear() {
      history = [];
      redoStack = [];
    },
  };
  return manager;
}
