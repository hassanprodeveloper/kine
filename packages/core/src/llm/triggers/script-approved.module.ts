// `script.approved` -> scenes node work (Task 1.22, Q-1-40): the committed event starts the scenes starter
// (`node-work/scenes.ts`, `script.extract`) on the node that `script.approve` already created `preparing`. The step's
// `onSuccess` writes the scene rows and `context/film.md` v1 in the transaction that moves the node to `ready`
// (Q-1-111). Dialogue and subjects are not persisted in slice 1 (Q-1-17a): they stay in `context/runs/<runId>/output.json`.
import type { KineError } from '@kine/schema';
import { KineErrorException } from '../../errors';
import { transitionNode, type NodeState } from '../../domain/node';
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

  function failNode(project: OpenProject, nodeId: string, err: unknown): void {
    const at = deps.now();
    const reason: KineError =
      err instanceof KineErrorException ? err.kine : { code: 'internal', message: err instanceof Error ? err.message : String(err), retryable: false, at };
    project.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT state FROM node WHERE id = ?').get(nodeId) as { state: NodeState } | undefined;
      if (row === undefined) return;
      // The column keeps the whole KineError (with `at`); the event schema's `state_reason` is the strict code/message/retryable triple.
      const t = transitionNode(row.state, 'failed');
      if (!t.ok) return;
      tx.sqlite.prepare('UPDATE node SET state = ?, state_reason_json = ?, updated_at = ? WHERE id = ?').run(t.state, JSON.stringify(reason), at, nodeId);
      project.events.emit([{ type: 'node.upserted', entityId: nodeId, data: { state: t.state, state_reason: { code: reason.code, message: reason.message, retryable: reason.retryable }, updated_at: at } }]);
    });
  }

  async function handle(project: OpenProject, versionId: string): Promise<void> {
    const node = project.db.sqlite.prepare('SELECT id, type, state, idem_key AS idemKey FROM node WHERE idem_key = ?').get(`scenes:${versionId}`) as
      | { id: string; type: string; state: NodeState; idemKey: string }
      | undefined;
    // Only a node still `preparing` starts here; a repeat approve emits no event and the starter guards duplicates.
    if (node === undefined || node.state !== 'preparing') return;
    try {
      await scenesWork.prepare({ project, runner: deps.runner, node, now: deps.now })();
    } catch (err) {
      // Preparation threw before any work started (script file missing, unknown version): the node must not stay `preparing` (B-H2).
      failNode(project, node.id, err);
      throw err;
    }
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
  dependsOn: ['project', 'llm-runner', 'diagnostics'],
  init(ctx) {
    const diagnostics = ctx.get('diagnostics');
    listener = attachScriptApproved({
      projects: ctx.get('projects'),
      runner: ctx.get('llmRunner'),
      now: () => ctx.now(),
      onError(err) {
        diagnostics.log('error', { where: 'script-approved', err });
        diagnostics.count('script-approved', err instanceof KineErrorException ? err.kine.code : 'internal');
      },
    });
  },
  stop() {
    listener?.detach();
  },
});

export default scriptApprovedModule;
