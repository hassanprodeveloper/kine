// Per-node-type work starters (Q-1-111): `node.retry` and the approval triggers start a node's work through
// `core/node-work/<type>.ts`, found by convention (DL-22; see registry.ts). A starter exports `starter = defineNodeWork({...})`.
import type { Catalog } from '../catalog';
import type { StepRunner } from '../llm/runner';
import type { OpenProject } from '../project/service';

export interface NodeWorkEnv {
  project: OpenProject;
  runner: Pick<StepRunner, 'runStep' | 'runChunks'>;
  node: { id: string; type: string; idemKey: string };
  /** Video models for the shot split's duration limit (A-15). Absent where no starter needs them. */
  models?(): { catalog: Pick<Catalog, 'get' | 'models'>; appDefaultVideoModel: string | null };
  now(): number;
  commandId?: string;
  clientId?: string;
}

export interface NodeWork {
  /** Node type (`node.type`) this starter serves. */
  type: string;
  /**
   * Preflight, synchronous: everything that can fail before a run exists (lookups, file reads). Throws a
   * `KineErrorException` the caller can show; nothing has been started or changed then, so the node stays as it was.
   * Returns the work: `run()` resolves when it ended. A second `run()` while the node's work is in flight resolves
   * at once without a second run. Run outcomes (failed, paused, interrupted) are recorded by the runner, not thrown.
   */
  prepare(env: NodeWorkEnv): () => Promise<void>;
}

export const defineNodeWork = (w: NodeWork): NodeWork => w;

