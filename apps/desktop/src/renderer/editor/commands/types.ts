// Edit command contracts (E3-T01b, A-E3-1, A-E3-2). An edit is a pure function over the editor project; the manager diffs it into a patch.
import type { EditorFps, EditorProject } from '@kine/schema';

export interface EditContext {
  fps: EditorFps;
  /** Ticks. */
  currentTime: number;
  selectedIds: readonly string[];
}

export interface EditResult {
  project: EditorProject;
  /** Element ids the user acted on; they become `origin:'user'` (A-E3-3). */
  targets: readonly string[];
  /** Set only by commands that intend a selection; undo restores the previous one for those only (upstream rule). */
  selection?: readonly string[];
}

export interface Command {
  label: string;
  /** `null`: nothing to do, nothing recorded. */
  apply(project: EditorProject, ctx: EditContext): EditResult | null;
}
