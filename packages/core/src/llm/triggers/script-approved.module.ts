// `script.approved` -> scenes node work (Task 1.22, Q-1-40): the committed event starts the scenes starter
// (`node-work/scenes.ts`, `script.extract`) on the node that `script.approve` already created `preparing`. The step's
// `onSuccess` writes the scene rows and `context/film.md` v1 in the transaction that moves the node to `ready`
// (Q-1-111). Dialogue and subjects are not persisted in slice 1 (Q-1-17a): they stay in `context/runs/<runId>/output.json`.
import type { NodeState } from '../../domain/node';
import { defineModule } from '../../modules';
import { starter as scenesWork } from '../../node-work/scenes';
import type { OpenProject, ProjectService } from '../../project/service';
import type { StepRunner } from '../runner';

export interface ScriptApprovedDeps {
  projects: Pick<ProjectService, 'onOpened'>;
  runner: Pick<StepRunner, 'runStep' | 'runChunks'>;
  now(): number;
  /** An unexpected failure of the trigger itself (never a run outcome: the runner already recorded those). */
  onError?(err: unknown): void;
}

export interface ScriptApprovedListener {
  detach(): void;
  /** Resolves when no extraction started by this listener is in flight (tests, shutdown). */
  idle(): Promise<void>;
}

export function attachScriptApproved(deps: ScriptApprovedDeps): ScriptApprovedListener {
  const pending = new Set<Promise<void>>();

  async function handle(project: OpenProject, versionId: string): Promise<void> {
    const node = project.db.sqlite.prepare('SELECT id, type, state, idem_key AS idemKey FROM node WHERE idem_key = ?').get(`scenes:${versionId}`) as
      | { id: string; type: string; state: NodeState; idemKey: string }
      | undefined;
    // Only a node still `preparing` starts here; a repeat approve emits no event and the starter guards duplicates.
    if (node === undefined || node.state !== 'preparing') return;
    await scenesWork.prepare({ project, runner: deps.runner, node, now: deps.now })();
  }

  const offOpened = deps.projects.onOpened((project) => {
    project.events.on('script.approved', (e) => {
      const p = handle(project, e.entityId).catch((err: unknown) => deps.onError?.(err));
      pending.add(p);
      void p.finally(() => pending.delete(p));
    });
  });

  return {
    detach: offOpened,
    async idle() {
      while (pending.size > 0) await Promise.all([...pending]);
    },
  };
}

let listener: ScriptApprovedListener | undefined;

export const scriptApprovedModule = defineModule({
  id: 'script-approved-trigger',
  dependsOn: ['project', 'llm-runner'],
  init(ctx) {
    listener = attachScriptApproved({ projects: ctx.get('projects'), runner: ctx.get('llmRunner'), now: () => ctx.now() });
  },
  stop() {
    listener?.detach();
  },
});

export default scriptApprovedModule;
